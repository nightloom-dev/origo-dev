#!/usr/bin/env python3
"""Records the answers of a relay at one block, as files for a site that has no server.

    python3 deploy/record.py [relay address] [folder]

Only GET requests go to the relay. The files are not checked against the rules of the network here: the site does that.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HEADER_BYTES = 212
# One day of blocks above the checkpoint block, that block and the 35 before it that its successors are checked against.
HEADERS = 2880 + 36
CONTEXT = 35
PER_REQUEST = 4096
# A block this deep is not replaced, so a header kept from an earlier attempt is still the same.
MATURITY = 18
ATTEMPTS = 10
# The same limits as the batches of the site.
BATCH_SLOTS, BATCH_SEGMENTS, SEGMENT_SLOTS = 128, 8, 65_536
# An address with more coins would take too much of the size limit.
MAX_COINS = 64
WITH_COINS = 6
# A day of blocks has only about a dozen miners, so the search goes on below it.
PROBES = 300
MAX_BYTES = 2_000_000
BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


class Moved(Exception):
    """A new block arrived while the answers were being asked."""


def address(raw):
    """The bech32m string (`o1…`) of the 32 bytes of an address."""
    bits = "".join(f"{byte:08b}" for byte in raw)
    bits += "0" * (-len(bits) % 5)
    data = [int(bits[i : i + 5], 2) for i in range(0, len(bits), 5)]
    checksum = 1
    # The prefix "o" as the checksum reads it, the data and six places for the checksum itself.
    for value in [ord("o") >> 5, 0, ord("o") & 31, *data, 0, 0, 0, 0, 0, 0]:
        top = checksum >> 25
        checksum = (checksum & 0x1FFFFFF) << 5 ^ value
        for bit, generator in enumerate((0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3)):
            if top >> bit & 1:
                checksum ^= generator
    checksum ^= 0x2BC830A3
    data += [checksum >> 5 * (5 - i) & 31 for i in range(6)]
    return "o1" + "".join(BECH32[value] for value in data)


def batches(indices):
    result, batch, segments = [], [], set()
    for index in indices:
        segment = index // SEGMENT_SLOTS
        if len(batch) == BATCH_SLOTS or (len(segments) == BATCH_SEGMENTS and segment not in segments):
            result.append(batch)
            batch, segments = [], set()
        batch.append(index)
        segments.add(segment)
    return result + [batch] if batch else result


def get(relay, path):
    for retry in range(4):
        try:
            with urllib.request.urlopen(relay + path, timeout=300) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            # Only the tip is asked for by its hash, and a block that replaced it may leave that hash unknown.
            if error.code == 404 and path.startswith("/v1/headers/"):
                raise Moved
            if error.code not in (429, 503) or retry == 3:
                sys.exit(f"record: the relay answered HTTP {error.code} to {path}")
            time.sleep(min(int(error.headers.get("Retry-After", 1)), 30))
        except OSError as error:
            sys.exit(f"record: the relay cannot be reached: {error}")


def get_json(relay, path):
    # Python keeps integers of any size, and the 64-bit numbers arrive as strings: nothing is rounded on the way.
    return json.loads(get(relay, path))


def height_of(header):
    return int.from_bytes(header[104:112], "little")


def headers_to(relay, tip, count, held):
    """`count` headers that end at `tip`. Those of `held`, an earlier answer, that are final are not asked again."""
    first = int(tip["height"]) - count + 1
    if first < 0:
        sys.exit(f"record: the chain is shorter than {count} blocks")
    kept = b""
    if held:
        start = height_of(held)
        end = min(start + len(held) // HEADER_BYTES, int(tip["height"])) - MATURITY
        if start <= first < end:
            kept = held[(first - start) * HEADER_BYTES : (end - start) * HEADER_BYTES]
    parts = [kept]
    for start in range(first + len(kept) // HEADER_BYTES, first + count, PER_REQUEST):
        asked = min(PER_REQUEST, first + count - start)
        parts.append(get(relay, f"/v1/headers?from={start}&count={asked}"))
    headers = b"".join(parts)
    if headers[-HEADER_BYTES:] != get(relay, f"/v1/headers/{tip['hash']}"):
        raise Moved
    return headers


def miners(relay, headers):
    """The miner of each block, from the newest of `headers` down to the first block of the chain."""
    while headers:
        for end in range(len(headers), 0, -HEADER_BYTES):
            yield headers[end - HEADER_BYTES + 112 : end - HEADER_BYTES + 144]
        first = height_of(headers)
        count = min(PER_REQUEST, first)
        headers = count and get(relay, f"/v1/headers?from={first - count}&count={count}")


def choose(relay, headers):
    """Addresses of the latest miners: one with several coins, some with few and one without any."""
    several, some, empty, seen = [], [], [], set()
    for miner in miners(relay, headers):
        if miner in seen:
            continue
        seen.add(miner)
        name = address(miner)
        coins = len(get_json(relay, f"/v1/owners/{name}/slots")["slots"])
        if coins == 0:
            empty.append(name)
        elif coins <= MAX_COINS:
            (several if coins > 1 and not several else some).append(name)
        if len(seen) == PROBES or (several and empty and len(some) >= WITH_COINS - 1):
            break
    chosen = several + some[: WITH_COINS - 1] + empty[:1]
    if not several or len(chosen) < 3:
        sys.exit(f"record: too few fitting addresses among the miners of {len(seen)} kinds")
    return chosen


def answers(relay, tip, name):
    slots = get_json(relay, f"/v1/owners/{name}/slots")["slots"]
    proofs = []
    for batch in batches(sorted({slot["slotIndex"] for slot in slots})):
        proof = get_json(relay, "/v1/slot-proofs?indices=" + ",".join(map(str, batch)))
        if proof["blockHash"] != tip["hash"]:
            raise Moved
        proofs.append(proof)
    return {"slots": slots, "proofs": proofs}


def snapshot(relay, count):
    """The tip, the headers and the answers for each address, all of one block."""
    headers, chosen = b"", None
    for attempt in range(1, ATTEMPTS + 1):
        tip = get_json(relay, "/v1/tip")
        try:
            headers = headers_to(relay, tip, count, headers)
            chosen = chosen or choose(relay, headers)
            found = {name: answers(relay, tip, name) for name in chosen}
            # The lists of slots and the empty ones name no block.
            if get_json(relay, "/v1/tip")["hash"] != tip["hash"]:
                raise Moved
            return tip, headers, found
        except Moved:
            print(f"record: a new block, starting again ({attempt} of {ATTEMPTS})", file=sys.stderr)
    sys.exit(f"record: a new block arrived in each of {ATTEMPTS} attempts, run again")


def encode(value):
    return json.dumps(value, separators=(",", ":")).encode()


def record(relay, folder, count=HEADERS):
    tip, headers, found = snapshot(relay.rstrip("/"), count)
    first = int(tip["height"]) - count + 1
    about = {
        "recordedAt": str(int(time.time())),
        "tip": tip,
        "firstHeight": str(first),
        "addresses": [{"address": name, "coins": len(answer["slots"])} for name, answer in found.items()],
    }
    files = {"about.json": encode(about), "headers.bin": headers}
    files.update({f"addresses/{name}.json": encode(answer) for name, answer in found.items()})

    heights = [height_of(headers[i:]) for i in range(0, len(headers), HEADER_BYTES)]
    size = sum(map(len, files.values()))
    if len(headers) != count * HEADER_BYTES or heights != list(range(first, first + count)):
        sys.exit("record: the headers are not one unbroken row")
    if not any(entry["coins"] > 1 for entry in about["addresses"]):
        sys.exit("record: no address has several coins any more, run again")
    if size > MAX_BYTES:
        sys.exit(f"record: the files take {size} bytes, more than {MAX_BYTES}")

    (folder / "addresses").mkdir(parents=True, exist_ok=True)
    for old in (folder / "addresses").glob("*.json"):
        old.unlink()
    for name, content in files.items():
        (folder / name).write_bytes(content)

    print(f"{len(found)} addresses, {size} bytes in {folder}, tip {tip['height']}")

    def block(position):
        # A header starts with the hash of the block before it.
        after = (position + 1) * HEADER_BYTES
        return f"height {first + position}, hash {headers[after : after + 32].hex()}"

    print(f"first header:              {block(0)}")
    # The site asks for 35 headers below a checkpoint block, so this is the lowest one the files can serve.
    if count > CONTEXT + 1:
        print(f"lowest checkpoint block:   {block(CONTEXT)}")


if __name__ == "__main__":
    arguments = sys.argv[1:]
    record(
        arguments[0] if arguments else "http://localhost",
        Path(arguments[1]) if len(arguments) > 1 else Path(__file__).resolve().parent.parent / "public" / "recorded",
    )
