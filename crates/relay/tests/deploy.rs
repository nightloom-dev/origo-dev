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
fn the_rpc_port_is_not_published_and_the_relay_only_to_this_machine() {
    let published: Vec<&str> = COMPOSE
        .split("\n    ports:\n")
        .skip(1)
        .flat_map(|list| {
            list.lines()
                .filter(|line| !line.trim_start().starts_with('#'))
                .map_while(|line| line.strip_prefix("      - "))
        })
        .collect();
    assert_eq!(
        published,
        [
            r#""9600:9600""#,
            r#""127.0.0.1:8787:8787""#,
            r#""${HTTP_PORT:-80}:80""#,
            r#""${HTTPS_PORT:-443}:443""#
        ]
    );
}
