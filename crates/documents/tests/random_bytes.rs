//! Noise behind the start of each kind of file, which takes a parser past its first check.

mod common;

use common::{random, through_every_parser};

#[test]
fn noise_after_a_true_start_gets_an_answer() {
    let payment = [&[0x02][..], &600u64.to_le_bytes(), &[0xa3]].concat();
    let starts: [&[u8]; 6] = [
        &payment,
        b"O1OBJRC4NOIDOBJ3\x03\x00",
        b"O1OBJRC5NOIDOBJ3\x03\x00",
        b"NOIDOBJ3\x03\x00",
        br#"{"format":"parano1d-contract","version":1,"opening_hex":""#,
        b"4e4f49444f424a330300",
    ];
    let mut random = random();
    for start in starts {
        for _ in 0..200 {
            let tail = (0..random() % 2000).map(|_| random() as u8);
            through_every_parser(&start.iter().copied().chain(tail).collect::<Vec<_>>());
        }
    }
}
