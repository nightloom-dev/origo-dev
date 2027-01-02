"""Shared helpers for scripts/hydrate, scripts/verify and Longhaul hooks. Stdlib only, Python 3.11+."""
import fcntl
import functools
import http.client
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import tomllib
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

PROFILE_DEFAULTS = {
    "machine": "",
    "plan": "max",
    "max_workers": 3,
    "review": "each",
    "review_batch": 5,
    "wake": True,
    "verify_lock": False,  # true: verify runs one at a time on this machine (timing tests flaky under load)
    "wake_interval": 20,
    "notify_url": "",  # ntfy-style URL: P0 messages and to:human are pushed to phones
    "board_url": "http://longhaul-vps",  # the board: the lead and the dispatcher report what runs (POST /live); "" = off
    "verify": "",  # "ci" | "local"; empty = the project's [process] verify
    "review_risk": True,  # small diff without contracts/ADR/protected paths → models.reviewer_small
    "review_small_lines": 150,
    "models": {"lead": "opus", "worker": "sonnet", "reviewer": "opus", "reviewer_small": "sonnet"},
    "dispatch": {"permission_mode": "auto", "interval": 60, "worker_timeout": 3600, "reviewer_timeout": 2400},
    "beads": {"host": "", "port": 3306, "user": ""},
}

# Paths a worker branch (<module>/<bd-id>) must not touch. Directories end with "/".
# e2e/ is not here: a worker may fix the scenarios its UI change breaks; verify flags it for the reviewer.
WORKER_PROTECTED = [
    "docs/spec/SPEC.md", "docs/spec/ACCEPTANCE.md", "scripts/",
    "docs/architecture/adr/", "docs/architecture/deps.allow", "docs/architecture/INVARIANTS.md",
    "docs/architecture/contracts/", "OWNERS", "AGENTS.md", "CLAUDE.md",
    ".github/", ".claude/", ".longhaul/",
]
HUMAN_ONLY = ["docs/spec/SPEC.md", "docs/spec/sources/"]  # agents never edit these, on any branch except human/*
CONTRACTS = ["docs/architecture/contracts/"]  # + [process] contracts of the profile; a change needs the neighbour

WORKER_BRANCH = re.compile(r"^(?!lead/|human/)([A-Za-z0-9_.-]+)/([A-Za-z0-9_-]+-[a-z0-9]{3,}(?:\.\d+)*)$")


def cloud_run():
    """The run this cloud session was started for (`scripts/cloud start` wrote it: gate, token, role, task, machine …);
    {} on a machine and before the start."""
    if os.environ.get("CLAUDE_CODE_REMOTE") != "true":
        return {}
    try:
        return json.loads((ROOT / ".longhaul" / "tmp" / "run.json").read_text())
    except (OSError, ValueError):
        return {}


def load_profile():
    """Machine profile: ~/.config/longhaul/machine.toml over defaults; LONGHAUL_MACHINE env wins. In a cloud session —
    the machine of the run; the board and the wake-channel are the dispatcher's."""
    p = json.loads(json.dumps(PROFILE_DEFAULTS))
    r = cloud_run()
    if r:
        return dict(p, machine=r["machine"], verify="ci", board_url="", wake=False, _path="run.json")
    path = Path(os.environ.get("LONGHAUL_MACHINE_CONFIG", "~/.config/longhaul/machine.toml")).expanduser()
    if path.is_file():
        with path.open("rb") as f:
            data = tomllib.load(f)
        for k, v in data.items():
            if isinstance(v, dict) and isinstance(p.get(k), dict):
                p[k].update(v)
            else:
                p[k] = v
    p["machine"] = os.environ.get("LONGHAUL_MACHINE") or p["machine"]
    p["_path"] = str(path) if path.is_file() else ""
    return p


# git and gh had no connection, so nothing was sent: even a push or a merge may be repeated.
UNSENT = re.compile(r"dial tcp|TLS handshake timeout|Could not resolve host|Failed to connect to|Couldn't connect to server")


def run(cmd, cwd=ROOT, env=None, timeout=None):
    """Run a command (list or shell string); return (returncode, combined output). git and gh without a connection are
    repeated twice (1 s, 3 s). A fetch or push may connect and then hear nothing (git has no limit for that): with a
    timeout of a minute or more it gets a quarter, a quarter and a half of it. Both are safe to repeat."""
    again = cmd[0] == "git" and {"fetch", "push"} & set(cmd[1:4]) and (timeout or 0) >= 60
    for pause in (1, 3, 0):
        limit = timeout / (4 if pause else 2) if again else timeout
        try:
            r = subprocess.run(cmd, cwd=cwd, env=env, shell=isinstance(cmd, str), timeout=limit,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        except FileNotFoundError as e:
            return 127, str(e)
        except subprocess.TimeoutExpired:
            if again and pause:
                continue
            return 124, f"timeout after {timeout}s: {cmd}"
        if r.returncode == 0 or not pause or cmd[0] not in ("git", "gh") or not UNSENT.search(r.stdout):
            return r.returncode, r.stdout
        time.sleep(pause)


def git(*args):
    """Output without the trailing newline; leading whitespace is data (`status --porcelain`, `diff --stat`)."""
    rc, out = run(["git", *args])
    return out.rstrip("\n") if rc == 0 else ""


def bd_env(profile):
    env = dict(os.environ)
    m, b = profile["machine"], profile["beads"]
    if m:
        env.setdefault("BEADS_ACTOR", m)
    if b.get("user") or m:
        env.setdefault("BEADS_DOLT_SERVER_USER", b.get("user") or m)
    if b.get("host"):
        env.setdefault("BEADS_DOLT_SERVER_HOST", str(b["host"]))
        env.setdefault("BEADS_DOLT_SERVER_PORT", str(b.get("port", 3306)))
    env.setdefault("BD_NON_INTERACTIVE", "1")
    env.setdefault("LC_ALL", "C.UTF-8")  # Cyrillic in grep/sort works the same on every machine
    return env


# Network hiccups between a machine and the Dolt server: worth a retry, not a failure.
TRANSIENT = re.compile(r"circuit breaker|connection refused|connection reset|broken pipe|i/o timeout|"
                       r"bad connection|invalid connection|unexpected EOF|timeout|no route to host|"
                       r"server has gone away|lost connection|gate unavailable", re.I)
REVOKED = ("запуск отозван или просрочен: остановись, больше ничего не пиши и не пушь. Новую сессию диспетчер запускает сам, "
           "человека об этом не проси")
BACKGROUND = "background"  # text of a `beat`: the turn is over, a background task of the session is not


def gate(r, path, body=None, timeout=75):
    """A request of the cloud run `r` to its gate (docs/CLOUD.md of Longhaul): (HTTP code, text); code 0 — no answer."""
    req = urllib.request.Request(f"{r['gate']}/{path}", None if body is None else json.dumps(body).encode(),
                                 {"Authorization": f"Bearer {r['token']}", "Content-Type": "application/json",
                                  "User-Agent": "longhaul"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode(errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")
    except (OSError, http.client.HTTPException) as e:
        return 0, str(e)


@functools.lru_cache(1)
def piped():
    """The text on stdin, read once: a retry sends it again, not an empty one."""
    return sys.stdin.read()


def gate_bd(r, args):
    """bd on the VPS through the gate: (rc, stdout, stderr), as the binary would answer."""
    code, text = gate(r, "bd", {"args": args, "stdin": piped() if any(
        a in ("-", "--stdin") or a.endswith("=-") for a in args) else ""})
    try:
        data = json.loads(text)
    except ValueError:
        data = {}
    if code == 200 and "rc" in data:
        return data["rc"], data.get("out") or "", data.get("err") or ""
    if code == 401:
        return 1, "", f"bd: {REVOKED}\n"
    if code == 0 or code >= 500:
        return 1, "", f"bd: gate unavailable ({code or text})\n"
    return 1, "", f"bd: отказ шлюза ({code}): {data.get('error') or text[:300]}\n"


def bd_call(profile, args, timeout=30, tries=1, cwd=ROOT):
    """Every bd call goes here: the binary on a machine, the gate in a cloud session. Transient network errors are
    retried (2s, 6s). Returns (rc, stdout, stderr)."""
    r = cloud_run()
    for n in range(tries):
        if r:
            rc, out, err = gate_bd(r, args)
        else:
            try:
                p = subprocess.run(["bd", *args], cwd=cwd, env=bd_env(profile), timeout=timeout, capture_output=True,
                                   text=True, errors="replace")
                rc, out, err = p.returncode, p.stdout, p.stderr
            except FileNotFoundError as e:
                rc, out, err = 127, "", f"{e}\n"
            except subprocess.TimeoutExpired:
                rc, out, err = 124, "", f"timeout after {timeout}s: bd {' '.join(args)[:200]}\n"
        if rc == 0 or not TRANSIENT.search(out + err) or n == tries - 1:
            break
        time.sleep(2 * 3 ** n)
    return rc, out, err


def bd_run(profile, args, timeout=30, tries=3):
    """`bd_call` with one output: (rc, text) — what matters comes last (the answer, or why it failed)."""
    rc, out, err = bd_call(profile, args, timeout, tries)
    return rc, out + err if rc else err + out


def bd_json(profile, *args, timeout=30):
    """Run `bd <args> --json` (with retries); return (data, error_text)."""
    rc, out, err = bd_call(profile, [*args, "--json"], timeout, 3)
    if rc != 0:
        out = (out + err).strip()
        return None, out.splitlines()[-1] if out else f"bd exit {rc}"
    try:
        start = min([i for i in (out.find("["), out.find("{")) if i >= 0], default=0)
        return json.loads(out[start:]), None
    except json.JSONDecodeError as e:
        return None, f"bd: bad json ({e})"


def project_db():
    """The project's Dolt database (.beads/metadata.json); "" if bd is not set up here."""
    if cloud_run():
        return cloud_run()["project"]
    try:
        return json.loads((ROOT / ".beads" / "metadata.json").read_text()).get("dolt_database") or ""
    except (OSError, ValueError):
        return ""


def board_post(profile, report):
    """A live report to the board (the dispatcher's agents, the lead): best effort, 5 s, never raises."""
    url, db = (profile.get("board_url") or "").rstrip("/"), project_db()
    if not url or not db or not profile.get("machine"):
        return
    body = json.dumps(dict(report, project=db, machine=profile["machine"])).encode()
    try:
        urllib.request.urlopen(urllib.request.Request(url + "/live", body, {"Content-Type": "application/json"}),
                               timeout=5).close()
    except (OSError, ValueError):
        pass


def common_dir():
    """Git dir shared by all worktrees of the repo (evidence and locks live there)."""
    d = git("rev-parse", "--path-format=absolute", "--git-common-dir")
    return Path(d) if d else ROOT / ".git"


def worktree_of(branch):
    """Path of the worktree that has `branch` checked out, or None."""
    for block in git("worktree", "list", "--porcelain").split("\n\n"):
        if f"branch refs/heads/{branch}" in block.splitlines():  # a whole line: api/x-1 is not api/x-11
            return block.splitlines()[0][len("worktree "):]
    return None


def dispatcher_running():
    """True if `scripts/dispatch` holds its lock in this repo (any worktree)."""
    f = common_dir() / "longhaul" / "dispatch.lock"
    if not f.is_file():
        return False
    with open(f, "a") as fh:
        try:
            fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
        fcntl.flock(fh, fcntl.LOCK_UN)
    return False


def reap(where, deleted=False):
    """Stop (TERM, after 3 s KILL) this user's processes whose cwd is inside `where` (a dir, or a name prefix like
    `.../tmp/wt-`), with their descendants: dev servers and browsers outlive the agent that started them.
    deleted=True: only those whose cwd was removed (`… (deleted)`). Only inside `.longhaul/tmp/` (never the main
    checkout); never this process, its ancestors, or a `claude` session. No /proc (macOS) — nothing. Returns the count."""
    prefix = str(where) if str(where).endswith(("/", "-")) else f"{where}/"
    if "/.longhaul/tmp/" not in prefix or not Path("/proc/self/stat").exists():
        return 0
    uid, kids, hit, spare = os.getuid(), {}, set(), set()
    for d in Path("/proc").iterdir():
        if not d.name.isdigit():
            continue
        try:
            if d.stat().st_uid != uid:
                continue
            cwd = os.readlink(d / "cwd")
            argv = (d / "cmdline").read_bytes().split(b"\0")[:2]
        except (OSError, ValueError, IndexError):
            continue
        pid = int(d.name)
        kids.setdefault(_stat(pid)[1], []).append(pid)
        if any(os.path.basename(a) == b"claude" or b"claude-code" in a for a in argv):
            spare.add(pid)  # a lead's (or anyone's) session; the dispatcher stops its own agents by timeout
        gone = cwd.endswith(" (deleted)")
        path = cwd[:-len(" (deleted)")] if gone else cwd
        if (gone or not deleted) and (path + "/").startswith(prefix):
            hit.add(pid)
    pid = os.getpid()
    while pid > 1 and pid not in spare:  # this process and its ancestors (land run by a shell in that worktree)
        spare.add(pid)
        pid = _stat(pid)[1]
    todo, victims = list(hit - spare), set()
    while todo:
        p = todo.pop()
        if p not in victims and p not in spare:
            victims.add(p)
            todo += kids.get(p, [])
    left = victims
    for sig in (signal.SIGTERM, signal.SIGKILL):
        for p in left:
            try:
                os.kill(p, sig)
            except OSError:
                pass
        for _ in range(30):
            left = {p for p in left if _stat(p)[0] not in "ZX"}
            if not left:
                break
            time.sleep(0.1)
    return len(victims)


def _stat(pid):
    """(state, ppid) from /proc/<pid>/stat; ("X", 0) if the process is gone."""
    try:
        f = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        return f[0], int(f[1])
    except (OSError, ValueError, IndexError):
        return "X", 0


def project_conf():
    """Project-level settings: `[process]` in .longhaul/verify.toml (gates, limits, unique numbers, gc)."""
    f = ROOT / ".longhaul" / "verify.toml"
    conf = tomllib.loads(f.read_text()) if f.is_file() else {}
    proc = {"gates": False, "max_agents": 0, "state_chars": 4000, "verify": "ci", "neighbor_timeout": 4, "contracts": [],
            "commits": "", "public": "", "private": [], "public_ok": []}
    proc.update(conf.get("process", {}))
    return conf, proc


# ---------- the public repository ----------

# What stays in the working repository when scripts/release publishes ([process] public); more — [process] private.
PRIVATE = [".longhaul/", ".claude/", ".codex/", ".opencode/", ".agents/", ".beads/", ".github/", ".mcp.json",
           ".gitleaksignore", "OWNERS", "docs/spec/", "docs/state/", "docs/architecture/", "docs/modules/", "docs/archive/",
           *(f"scripts/{x}" for x in ("bd", "cloud", "dispatch", "hydrate", "land", "lhlib.py", "release", "verify"))]
PUBLIC = ".longhaul/public/"  # files of the public repository only (its CI), on top of the rest
LEAK = (r"(?i:longhaul|\bAGENTS\.md|\bCLAUDE\.md|co-authored-by: *claude|generated (?:with|by) \[?claude)"
        r"|scripts/(?:bd|dispatch|hydrate|land|release|verify)(?![\w-]|\.\w)|docs/(?:spec|state|architecture|modules)/"
        r"|\bADR-\d{3,4}\b|\bINV-\d{1,2}\b|\bSPEC §|\b(?:ACCEPTANCE|ASSUMPTIONS|INVARIANTS|MILESTONES|SPEC)\.md\b"
        r"|\bdeps\.allow\b")
# released: the last published commit of main; public: what it became there; next: what is about to become public
RELEASED = "+refs/longhaul/*:refs/longhaul/*"
SLICE_MAX = 30  # merges in one public commit: more is not a slice, scripts/release asks to cut it with --at


def public_url():
    """The public repository next to this one: the same host, the same way in."""
    return re.sub(r"[^/:]+/[^/:]+/?$", f"{project_conf()[1]['public']}.git", git("remote", "get-url", "origin"))


def unreleased(upto="origin/main"):
    """How many merges to main, up to this one, the public repository does not have."""
    done = git("rev-parse", "-q", "--verify", "refs/longhaul/released")
    return int(git("rev-list", "--count", "--first-parent", f"{done}..{upto}" if done else upto) or 0)


def public_path(path, private):
    """The name of a file in the public repository; "" — it stays here."""
    if path.startswith(PUBLIC):
        return path[len(PUBLIC):]
    return "" if under(path, private) or Path(path).name in ("AGENTS.md", "CLAUDE.md") else path


def public_tree(commit):
    """The git tree of `commit` as the public repository gets it."""
    own, over, private = {}, {}, PRIVATE + project_conf()[1]["private"]
    for line in filter(None, git("ls-tree", "-rz", "--full-tree", commit).split("\0")):
        what, path = line.split("\t", 1)
        name = public_path(path, private)
        if name:
            (over if path.startswith(PUBLIC) else own)[name] = what
    with tempfile.TemporaryDirectory() as d:
        env = dict(os.environ, GIT_INDEX_FILE=f"{d}/index")
        subprocess.run(["git", "update-index", "-z", "--index-info"], cwd=ROOT, env=env, check=True, text=True,
                       input="".join(f"{what}\t{path}\0" for path, what in {**own, **over}.items()))
        return subprocess.run(["git", "write-tree"], cwd=ROOT, env=env, check=True, text=True, capture_output=True).stdout.strip()


def leaking():
    """A check of one line: it speaks of the agents' kitchen — its files, rules, documents, task ids; a reader outside has
    none of them. An id is what is landed in main, the task of this branch, or looks like one: demo-k3f, not demo-app."""
    log = git("log", "--format=%s%x01%b%x02", "origin/main" if git("rev-parse", "-q", "--verify", "origin/main") else "HEAD")
    known = {task_in(*(x.strip().split("\1") + [""])[:2]) for x in log.split("\2")} | {(worker_branch(current_branch()) or ("", ""))[1]}
    db = re.escape(project_db())
    ids = [re.escape(x) for x in sorted(filter(None, known))]
    if db:
        ids.append(rf"{db}-(?:[a-z0-9]{{3,}}(?:\.\d+)+|(?=[a-z]*\d)(?!v\d)[a-z0-9]{{3,4}})")
    bad = re.compile("|".join([LEAK, *(rf"(?<![\w-]){x}(?![\w-])" for x in ids)]))
    fine = [re.compile(x) for x in project_conf()[1]["public_ok"]]
    return lambda text: bool(bad.search(text)) and not any(x.search(text) for x in fine)


def leaks(tree="", only=None):
    """(lines of the public files with a leak: ["src/a.ts:12: text"], public files with Cyrillic). `tree` — a git tree with
    public names, else the working tree; only — these files."""
    leak, private, names = leaking(), PRIVATE + project_conf()[1]["private"], {}
    listed = git("ls-tree", "-rz", "--name-only", "--full-tree", tree) if tree else git("ls-files", "-zco", "--exclude-standard")
    for path in filter(None, listed.split("\0")):
        name = path if tree else public_path(path, private)
        if name and (only is None or path in only) and (tree or path != name or not (ROOT / PUBLIC / path).is_file()):
            names[path] = name  # not a file that .longhaul/public/ has its own version of
    bad, cyr = [f"{path}: имя файла" for path, name in names.items() if leak(name)], set()
    where = [tree] if tree else ["--untracked", *(["--", *(f":(literal){p}" for p in names)] if only is not None else [])]
    if not names:
        return bad, []
    with subprocess.Popen(["git", "grep", "-nIz", "-e", "", *where], cwd=ROOT, stdout=subprocess.PIPE, text=True, errors="replace") as p:
        for line in p.stdout:  # as it comes: all the text of a project does not fit the memory of a small server
            path, n, text = (line.rstrip("\n").split("\0", 2) + ["", ""])[:3]
            path = path.removeprefix(f"{tree}:") if tree else path
            if path not in names:
                continue
            if leak(text):
                bad.append(f"{path}:{n}: {text.strip()[:120]}")
            if CYRILLIC.search(text):
                cyr.add(path)
    return bad, sorted(cyr)


def github_author():
    """The GitHub user of gh as an author of commits, with the address GitHub gives to hide the real one; {} if gh did
    not answer."""
    rc, out = run(["gh", "api", "user"], timeout=30)
    try:
        u = json.loads(out)
        return {"name": u["login"], "email": f"{u['id']}+{u['login']}@users.noreply.github.com"}
    except (ValueError, KeyError, TypeError):
        return {}


# ---------- commit messages ----------

ID_RE = r"[A-Za-z0-9_-]+-[a-z0-9]{3,}(?:\.\d+)*"
SUBJECT = re.compile(r"(?:feat|fix|docs|refactor|perf|test|build|ci|chore|style|revert)(?:\([a-z0-9][a-z0-9._/-]*\))?!?: \S.*")
CYRILLIC = re.compile(r"[\u0400-\u04FF]")
SECTIONS = ("What", "Why", "Testing")  # of the first commit of a worker branch: it becomes the PR


def conventional():
    return project_conf()[1]["commits"] == "conventional"


def message_problem(text, task_id=""):
    """Why a commit message (or a PR title and body) does not fit [process] commits = "conventional"; "" — it fits."""
    subject = text.strip().partition("\n")[0]
    if CYRILLIC.search(re.sub(r"(?m)^[A-Za-z-]+-by: .*$", "", text)):  # names of people stay as they are
        return "есть кириллица — весь текст по-английски"
    if subject.startswith(('Revert "', 'Reapply "')):  # git revert, the button on GitHub
        return ""
    if not SUBJECT.fullmatch(subject):
        return "заголовок не вида `feat(web): add the login form` (feat fix docs refactor perf test build ci chore)"
    if len(subject) > 72:
        return f"заголовок {len(subject)} символов > 72"
    if task_id and task_id in subject:
        return f"id задачи {task_id} в заголовке — не нужен, его добавит land"
    return ""


def task_in(title, body):
    """The task of a PR or of its squash commit: `Task: <id>` in the text, in the old format — `<id>: …` in the title."""
    m = re.match(rf"({ID_RE}):", title)
    return m.group(1) if m else (re.findall(r"(?m)^Task: (\S+)\s*$", body or "") or [""])[-1]  # land adds its own at the end


def first_message(base, head):
    """(subject, body) of the first commit of a branch: the title and the text of its PR."""
    text = git("log", "--reverse", "--no-merges", "--format=%B%x00", f"{base}..{head}").split("\0")[0].strip()
    subject, _, body = text.partition("\n")
    return subject, body.strip()


def owners():
    """OWNERS -> {module: (machine, [paths])}."""
    res = {}
    f = ROOT / "OWNERS"
    if not f.is_file():
        return res
    for line in f.read_text().splitlines():
        parts = line.split("#", 1)[0].split()
        if len(parts) >= 3:
            res[parts[0]] = (parts[1], parts[2:])
    return res


def under(path, prefixes):
    return any(path == p or (p.endswith("/") and path.startswith(p)) for p in prefixes)


def current_branch():
    """A merge queue group (gh-readonly-queue/main/pr-12-<sha>) is main-to-be: main's rules, not a worker's."""
    b = (os.environ.get("LONGHAUL_BRANCH") or os.environ.get("GITHUB_HEAD_REF")
         or git("rev-parse", "--abbrev-ref", "HEAD"))
    return re.sub(r"^gh-readonly-queue/([^/]+)/.*", r"\1", b)


def worker_branch(branch):
    """'<module>/<bd-id>' -> (module, id) or None."""
    m = WORKER_BRANCH.match(branch or "")
    return (m.group(1), m.group(2)) if m else None


def worker_protected():
    """Base protected paths + profile extras (`worker_protected` in .longhaul/verify.toml)."""
    f = ROOT / ".longhaul" / "verify.toml"
    extra = tomllib.loads(f.read_text()).get("worker_protected", []) if f.is_file() else []
    return WORKER_PROTECTED + extra


def worker_may_not_write(path):
    return under(path, worker_protected())


def protected_for(branch, path):
    """Reason string if `path` must not be changed on `branch`, else None."""
    if under(path, HUMAN_ONLY) and not (branch == "main" or (branch or "").startswith("human/")):
        return "ТЗ и его исходники меняет только человек (ветка human/* или main)"
    if worker_branch(branch) and worker_may_not_write(path):
        return "защищённый путь: воркеру только чтение"
    return None


def verify_mode(profile=None):
    """'ci': the worker runs `verify --fast` and pushes, full verify is the CI run on that SHA;
    'local': full verify on this machine (CI does not start, e.g. Actions billing). Machine overrides project."""
    p = profile or load_profile()
    mode = p.get("verify") or project_conf()[1]["verify"]
    return mode if mode in ("ci", "local") else "ci"


def contract_paths():
    return CONTRACTS + list(project_conf()[1].get("contracts") or [])


def meta_of(task):
    m = task.get("metadata")
    return m if isinstance(m, dict) else {}


# ---------- diff of a branch ----------

LOCKS = re.compile(r"(^|/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|bun\.lockb?|[\w.-]+\.lockfile)$")
NOT_CODE = re.compile(r"(^|/)(fixtures?|__snapshots__|snapshots|vendor|testdata|golden)(/|$)|\.snap$|"
                      r"\.(png|jpe?g|webp|gif|svg|ico|riv|blend|mp4|ttf|otf|woff2?|bin|wasm|zip|pdf)$", re.I)


def diff_lines(base, head=None, exclude=()):
    """Added+deleted lines of the branch against `base` (working tree when head is None), without lock files,
    fixtures, snapshots, binaries and `exclude` globs. Untracked files count as added."""
    import fnmatch
    rc, out = run(["git", "diff", "--numstat", base, *([head] if head else [])])
    rows = [line.split("\t") for line in out.splitlines() if line.count("\t") >= 2] if rc == 0 else []
    if not head:
        for rel in git("ls-files", "--others", "--exclude-standard").splitlines():
            f = ROOT / rel
            try:
                rows.append([str(len(f.read_text().splitlines())), "0", rel])
            except (UnicodeDecodeError, OSError):
                pass
    n = 0
    for a, d, path in rows:
        if a == "-" or LOCKS.search(path) or NOT_CODE.search(path) or any(fnmatch.fnmatch(path, g) for g in exclude):
            continue
        n += int(a) + int(d)
    return n


def fork_point(sha):
    """Where the branch of `sha` left main."""
    return git("merge-base", sha, "origin/main") or git("merge-base", sha, "main")


def patch_id(sha):
    """Stable id of the task's own change (diff from its fork point): equal after a clean rebase or merge of main."""
    base = fork_point(sha)
    if not base:
        return ""
    diff = run(["git", "diff", f"{base}..{sha}"])[1]
    r = subprocess.run(["git", "patch-id", "--stable"], cwd=ROOT, input=diff, capture_output=True, text=True)
    return (r.stdout.split() or [""])[0]


def same_change(sha, head):
    """`sha` (approved earlier) is `head`, or the same patch on a newer main."""
    if not sha or len(sha) < 7:
        return False
    if head.startswith(sha):
        return True
    pid = patch_id(sha)
    return bool(pid) and pid == patch_id(head)


def since_approve(meta, base, head):
    """An approved patch that changed since (a rebase, fixes): (tree, old base), where `git diff <tree> <head>` is what the
    reviewer has not seen — the tree is the approved patch carried to the new base, conflict markers included. None: no
    approve on another commit, that commit is gone, or git < 2.40."""
    sha = meta.get("review_sha") or ""
    if meta.get("review") != "approved" or sha == head or git("cat-file", "-t", sha) != "commit":
        return None
    old = fork_point(sha)
    rc, out = run(["git", "merge-tree", "--write-tree", "--no-messages", f"--merge-base={old}", base, sha])
    return (out.split()[0], old) if old and rc in (0, 1) and out.strip() else None


# ---------- CI ----------

def ci_runs(sha):
    """Latest run of each workflow for a commit, or None if gh is unavailable."""
    rc, out = run(["gh", "run", "list", "--commit", sha, "-L", "30", "--json",
                   "databaseId,workflowName,status,conclusion,url,event"], timeout=60)
    if rc != 0 or not out.strip().startswith("["):
        return None
    latest = {}
    for r in json.loads(out):  # newest first; push and pull_request runs of one workflow count once
        latest.setdefault(r.get("workflowName") or r["databaseId"], r)
    return list(latest.values())


def not_started(run_id):
    """A billing-blocked run fails at once: its jobs have no steps."""
    rc, out = run(["gh", "run", "view", str(run_id), "--json", "jobs"], timeout=60)
    try:
        jobs = (json.loads(out).get("jobs") or []) if rc == 0 else []
    except ValueError:
        return False
    return bool(jobs) and all(not j.get("steps") for j in jobs)


def ci_state(sha, wait=0):
    """CI of a commit: ('pass'|'fail'|'pending'|'none'|'not-started', detail). wait>0 blocks up to `wait` s:
    runs must appear within 3 min, then each is followed by `gh run watch` (no polling by a model)."""
    start = time.time()
    while True:
        runs = ci_runs(sha)
        if runs is None:
            return "none", "gh недоступен"
        pending = [r for r in runs if r.get("status") != "completed"]
        left = wait - (time.time() - start)
        if (runs and not pending) or left <= 0 or (not runs and time.time() - start > 180):
            break
        if pending:
            run(["gh", "run", "watch", str(pending[0]["databaseId"]), "--interval", "15"], timeout=max(30, left))
        else:
            time.sleep(min(15, max(1, left)))
    if not runs:
        return "none", "на этот коммит нет прогонов CI (ветка не запушена или Actions не запускаются)"
    if pending:
        return "pending", ", ".join(r["workflowName"] for r in pending)
    bad = [r for r in runs if r.get("conclusion") not in ("success", "skipped", "neutral")]
    if not bad:
        return "pass", ", ".join(r["workflowName"] for r in runs)
    if all(r.get("conclusion") == "failure" and not_started(r["databaseId"]) for r in bad):
        return "not-started", (f"{bad[0]['workflowName']}: job без шагов — Actions не стартуют (биллинг или настройки). "
                               "Переключись на `verify = \"local\"` (machine.toml или [process] в .longhaul/verify.toml)")
    return "fail", "; ".join(f"{r['workflowName']}: {r.get('conclusion')} {r.get('url', '')}" for r in bad)


def pulls(query, limit=100):
    """PRs of the repo (REST objects), the last updated first; None if gh failed. Not `gh pr list`: it is GraphQL, and
    GitHub's proxy of cloud sessions refuses GraphQL."""
    out = []
    for page in range(1, limit // 100 + 1):
        rc, js = run(["gh", "api", f"repos/{{owner}}/{{repo}}/pulls?{query}&sort=updated&direction=desc&per_page=100"
                      f"&page={page}"], timeout=60)
        if rc != 0 or not js.strip().startswith("["):
            return None
        got = json.loads(js)
        out += got
        if len(got) < 100:
            break
    return out


# ---------- events for the lead ----------

def notify_lead(text, kind="dispatch"):
    """Local event for the lead: wake-channel and `hydrate wait` deliver files of the inbox and delete them."""
    d = common_dir() / "longhaul" / "inbox"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{time.time_ns()}-{kind}.md").write_text(text.strip() + "\n")


def find_branch(task_id, meta=None):
    """Branch of a task: metadata `branch`, else the one local `*/<id>`; None if not unique."""
    if (meta or {}).get("branch"):
        return meta["branch"]
    local = [b for b in git("for-each-ref", "--format=%(refname:short)", "refs/heads").splitlines()
             if b.endswith(f"/{task_id}")]
    return local[0] if len(local) == 1 else None


def review_model(profile, base, head):
    """(model, why): a small diff that touches no contracts, ADR or protected paths gets models.reviewer_small."""
    models = profile["models"]
    if not profile.get("review_risk") or not models.get("reviewer_small"):
        return models["reviewer"], "review_risk выключен"
    files = git("diff", "--name-only", f"{base}..{head}").splitlines()
    risky = [f for f in files if under(f, contract_paths()) or worker_may_not_write(f) or under(f, HUMAN_ONLY)]
    n = diff_lines(base, head)
    if risky:
        return models["reviewer"], f"трогает {risky[0]}"
    if n > int(profile.get("review_small_lines") or 0):
        return models["reviewer"], f"{n} строк > {profile.get('review_small_lines')}"
    return models["reviewer_small"], f"{n} строк, без контрактов, ADR и защищённых путей"
