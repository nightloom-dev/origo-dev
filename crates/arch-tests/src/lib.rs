//! Boundaries between modules.
//! The graph: direct dependencies (normal, build, dev; all targets) of every workspace crate, from `cargo tree`.
//! A module is a workspace crate except `contracts`, `arch-tests` and `wasm`, which only joins the modules into one file.

#[cfg(test)]
mod tests {
    use std::collections::{BTreeMap, BTreeSet};
    use std::process::Command;

    const CONTRACTS: &str = "contracts";
    const SELF: &str = "arch-tests";
    /// The crate that exports the modules to JavaScript. It may depend on all of them; nobody may depend on it.
    const COMPOSITION: &str = "wasm";

    /// Workspace crate -> its direct dependencies.
    fn graph() -> BTreeMap<String, BTreeSet<String>> {
        let manifest = concat!(env!("CARGO_MANIFEST_DIR"), "/../../Cargo.toml");
        let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".into());
        let out = Command::new(cargo)
            .args(["tree", "--workspace", "--manifest-path", manifest, "--depth", "1", "--prefix", "depth"])
            .args(["--edges", "normal,build,dev", "--target", "all", "--format", "{p}"])
            .output()
            .expect("cargo tree");
        assert!(out.status.success(), "cargo tree: {}", String::from_utf8_lossy(&out.stderr));
        let mut g: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        let mut root = String::new();
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            // "0api v0.0.0 (/…/crates/api)" is a root, "1contracts v0.0.0 (…)" a direct dependency.
            let name = line.trim_start_matches(|c: char| c.is_ascii_digit());
            let name = name.split_whitespace().next().unwrap_or_default().to_string();
            match line.as_bytes().first() {
                Some(b'0') => {
                    g.entry(name.clone()).or_default();
                    root = name;
                }
                Some(b'1') => {
                    g.get_mut(&root).expect("a dependency before its root").insert(name);
                }
                _ => {}
            }
        }
        assert!(g.contains_key(CONTRACTS), "no crate {CONTRACTS} in the workspace: {g:?}");
        g
    }

    #[test]
    fn modules_depend_on_each_other_only_via_contracts() {
        let g = graph();
        let bad: Vec<String> = g
            .iter()
            .filter(|(m, _)| *m != CONTRACTS && *m != SELF && *m != COMPOSITION)
            .flat_map(|(m, deps)| {
                deps.iter()
                    .filter(|d| g.contains_key(*d) && *d != CONTRACTS)
                    .map(move |d| format!("{m} -> {d}"))
            })
            .collect();
        assert!(bad.is_empty(), "a module depends on a module past contracts: {bad:?}");
    }

    #[test]
    fn contracts_are_leaves() {
        let g = graph();
        let bad: Vec<&String> = g[CONTRACTS].iter().filter(|d| g.contains_key(*d)).collect();
        assert!(bad.is_empty(), "contracts depends on workspace crates: {bad:?}");
    }

    /// A verified block may be created only where headers are checked. Test code is free to create one.
    #[test]
    fn only_header_checks_create_a_verified_block() {
        let crates = concat!(env!("CARGO_MANIFEST_DIR"), "/..");
        let mut bad = Vec::new();
        for entry in std::fs::read_dir(crates).expect("crates/") {
            let dir = entry.expect("a directory entry").path();
            let name = dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
            if ["chain", "history", CONTRACTS, SELF].contains(&name.as_str()) {
                continue;
            }
            let mut queue = vec![dir.join("src")];
            while let Some(path) = queue.pop() {
                if path.is_dir() {
                    queue.extend(std::fs::read_dir(&path).expect("a source directory").map(|e| e.expect("an entry").path()));
                } else if path.extension().is_some_and(|e| e == "rs") {
                    let text = std::fs::read_to_string(&path).expect("a source file");
                    let code = text.split("#[cfg(test)]").next().unwrap_or_default();
                    if code.contains("from_checked_header") {
                        bad.push(path.display().to_string());
                    }
                }
            }
        }
        assert!(bad.is_empty(), "a verified block is created outside the header checks: {bad:?}");
    }
}
