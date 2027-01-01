//! Boundaries between modules.
//! The graph: direct dependencies (normal, build, dev; all targets) of every workspace crate, from `cargo tree`.
//! A module is a workspace crate except `contracts` and `arch-tests`.

#[cfg(test)]
mod tests {
    use std::collections::{BTreeMap, BTreeSet};
    use std::process::Command;

    const CONTRACTS: &str = "contracts";
    const SELF: &str = "arch-tests";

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
            .filter(|(m, _)| *m != CONTRACTS && *m != SELF)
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
}
