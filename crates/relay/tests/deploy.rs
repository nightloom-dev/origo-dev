//! The files that start the relay next to a node.

const COMPOSE: &str = include_str!("../../../deploy/compose.yml");
const NODE_IMAGE: &str = include_str!("../../../deploy/node.Dockerfile");
const UPSTREAM: &str = include_str!("../../../vendor/upstream.json");

#[test]
fn the_node_is_built_from_the_commit_of_the_vendored_rules() {
    let upstream: serde_json::Value = serde_json::from_str(UPSTREAM).unwrap();
    let commit = upstream["commit"].as_str().unwrap();
    assert!(NODE_IMAGE.contains(&format!("/archive/{commit}.tar.gz ")));
}

#[test]
fn only_the_relay_and_the_peer_port_are_published() {
    let published: Vec<&str> = COMPOSE
        .split("\n    ports:\n")
        .skip(1)
        .flat_map(|list| list.lines().map_while(|line| line.strip_prefix("      - ")))
        .collect();
    assert_eq!(published, [r#""9600:9600""#, r#""8787:8787""#]);
}
