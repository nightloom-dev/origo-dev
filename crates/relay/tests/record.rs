//! The script that records the answers of the relay for a site without a server.

use std::process::Command;

use noid_poseidon2b::primitives::Address;

/// Runs Python in `deploy/` and returns what it printed.
fn python(arguments: &[&str]) -> String {
    let output = Command::new("python3")
        .arg("-B")
        .args(arguments)
        .current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../../deploy"))
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}

#[test]
fn the_recorder_passes_its_tests() {
    python(&["-m", "unittest", "test_record"]);
}

#[test]
fn the_recorder_writes_addresses_as_the_network_does() {
    let raw: [u8; 32] = std::array::from_fn(|index| (index * 37) as u8);
    let code = format!("import record; print(record.address(bytes({raw:?})))");
    assert_eq!(python(&["-c", &code]).trim(), Address(raw).to_bech32());
}
