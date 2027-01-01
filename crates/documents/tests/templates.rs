//! Each application contract of the network is named; anything that differs from it in one place is not.

use contracts::ContractFacts;
use documents::decode_contract;
use noid_poseidon2b::primitives::Address;
use noid_tx::experimental_object::ObjectOpening;
use noid_tx::experimental_object::applications::{
    PeriodBudget, RecurringPayment, TrancheVesting, allowance_wallet, period_budget_wallet,
    recurring_payment, refundable_payment, timelocked_vault, tranche_vesting,
};
use noid_tx::experimental_object::integer_program::pack_state;
use noid_tx::experimental_object::policy::{
    ANY_PAYOUT_RECIPIENT, CLAIM_CLOSE, CLAIM_CONTINUE, RECOVERY_CONTINUE,
};

const A: Address = Address([1; 32]);
const B: Address = Address([2; 32]);
const DEADLINE: u64 = 900;

fn budget(recipient: Option<Address>) -> ObjectOpening {
    let terms = PeriodBudget {
        start_height: 100,
        period_blocks: 10,
        budget: 50,
        recover_at: DEADLINE,
        max_fee: 1,
        max_payout: 20,
        min_retained: 2,
    };
    period_budget_wallet(A, B, recipient, terms).unwrap()
}

fn recurring() -> ObjectOpening {
    let terms = RecurringPayment {
        first_due_height: 100,
        period_blocks: 10,
        payment: 7,
        recover_at: DEADLINE,
        max_fee: 1,
    };
    recurring_payment(A, B, terms).unwrap()
}

fn vesting() -> ObjectOpening {
    let terms = TrancheVesting {
        first_unlock_height: 100,
        period_blocks: 10,
        tranche_amount: 7,
        mature_at: DEADLINE,
        max_fee: 1,
    };
    tranche_vesting(A, terms).unwrap()
}

/// Every template with the block from which everything can be taken.
fn templates() -> Vec<(&'static str, Option<u64>, ObjectOpening)> {
    let at = Some(DEADLINE);
    vec![
        (
            "refundable_payment",
            None,
            refundable_payment(A, B, DEADLINE, 5),
        ),
        ("timelocked_vault", at, timelocked_vault(A, DEADLINE, 5)),
        (
            "allowance_wallet",
            at,
            allowance_wallet(A, B, None, DEADLINE, 1, 20, 2),
        ),
        (
            "allowance_wallet",
            at,
            allowance_wallet(A, B, Some(B), DEADLINE, 1, 20, 2),
        ),
        (
            "allowance_wallet",
            at,
            allowance_wallet(A, B, Some(A), DEADLINE, 1, 20, 2),
        ),
        ("period_budget", at, budget(None)),
        ("period_budget", at, budget(Some(B))),
        ("recurring_payment", at, recurring()),
        ("tranche_vesting", at, vesting()),
    ]
}

fn facts(opening: &ObjectOpening) -> ContractFacts {
    decode_contract(&opening.to_bytes().unwrap()).facts.unwrap()
}

fn named(opening: &ObjectOpening) -> (Option<String>, Option<u64>) {
    let facts = facts(opening);
    (facts.template, facts.unlock_height)
}

#[test]
fn every_template_is_named() {
    for (name, unlock, opening) in templates() {
        assert_eq!(named(&opening), (Some(name.into()), unlock), "{opening:?}");
    }
}

#[test]
fn a_program_is_still_named_after_calls_moved_its_counters() {
    // The last values are past the deadline: a late call schedules the next one there.
    for (name, unlock, opening) in [
        ("period_budget", Some(DEADLINE), budget(None)),
        ("recurring_payment", Some(DEADLINE), recurring()),
        ("tranche_vesting", Some(DEADLINE), vesting()),
    ] {
        for state in [[3, 120], [14, DEADLINE + 9]] {
            let called = opening.successor(pack_state(state));
            assert_eq!(named(&called), (Some(name.into()), unlock), "{state:?}");
        }
    }
}

#[test]
fn counters_that_no_call_can_leave_are_not_a_template() {
    // The period of all three is 10, the budget of a window is 50.
    let late = DEADLINE + 10;
    for (opening, states) in [
        (budget(None), vec![[51, 120], [50, late], [50, u64::MAX]]),
        (recurring(), vec![[0, DEADLINE], [1, late]]),
        (vesting(), vec![[0, DEADLINE], [7, late]]),
    ] {
        for state in states {
            let forged = opening.successor(pack_state(state));
            assert_eq!(named(&forged), (None, None), "{state:?}");
        }
    }
}

#[test]
fn counters_on_a_contract_without_a_program_are_not_a_template() {
    for (_, _, opening) in templates() {
        if opening.program.iter().flatten().all(|field| field.0 == 0) {
            assert_eq!(named(&opening.successor(pack_state([1, 0]))), (None, None));
        }
    }
}

#[test]
fn one_changed_instruction_is_not_a_template() {
    for (_, _, opening) in templates() {
        for step in 0..opening.program.len() {
            // Bit 19 inverts the condition, the second field is the number the instruction carries.
            for (field, bit) in [(0, 1 << 19), (1, 1)] {
                let mut changed = opening.clone();
                changed.program[step][field].0 ^= bit;
                let found = facts(&changed).template;
                // The numbers of a schedule are its terms: another amount or period is the same template.
                let term = field == 1 && is_term(&opening, step);
                assert_eq!(
                    found.is_some(),
                    term,
                    "step {step} field {field}: {opening:?}"
                );
            }
        }
    }
}

/// The instructions whose number is a parameter of the constructor.
fn is_term(opening: &ObjectOpening, step: usize) -> bool {
    if opening.program == budget(None).program {
        [0, 3, 4].contains(&step)
    } else if opening.program == recurring().program || opening.program == vesting().program {
        // The amount is also the payout limit, so on its own it cannot change.
        step == 3
    } else {
        false
    }
}

#[test]
fn another_mode_is_not_a_template() {
    for (_, _, opening) in templates() {
        for bit in [
            CLAIM_CONTINUE,
            CLAIM_CLOSE,
            RECOVERY_CONTINUE,
            ANY_PAYOUT_RECIPIENT,
        ] {
            let mut changed = opening.clone();
            changed.rules.modes ^= bit;
            // A wallet pinned to its own spending key differs from the open one by this bit alone.
            let own_key = bit == ANY_PAYOUT_RECIPIENT
                && changed.claim_recipient == changed.claim_authority
                && ["allowance_wallet", "period_budget"]
                    .map(|name| Some(name.into()))
                    .contains(&facts(&opening).template);
            // Some changes give, field for field, another contract of the list: a vault that may also be closed early is a
            // refundable payment to its own owner, and one that may also pay is a wallet with a single key.
            let vault = opening == timelocked_vault(A, DEADLINE, 5);
            let expected = match bit {
                CLAIM_CLOSE if vault => {
                    assert_eq!(changed, refundable_payment(A, A, DEADLINE, 5));
                    Some("refundable_payment")
                }
                CLAIM_CONTINUE if vault => {
                    let wallet = allowance_wallet(A, A, Some(A), DEADLINE, 5, 0, 0);
                    assert_eq!(changed, wallet);
                    Some("allowance_wallet")
                }
                _ if own_key => Some("same"),
                _ => None,
            };
            let found = facts(&changed).template;
            match expected {
                Some("same") => assert_eq!(found, facts(&opening).template, "{bit}: {opening:?}"),
                name => assert_eq!(found.as_deref(), name, "{bit}: {opening:?}"),
            }
        }
    }
}

#[test]
fn a_changed_limit_or_party_is_not_the_template() {
    let other = Address([3; 32]);
    // A fee above the budget of a window, and a reserve below the fee: no constructor builds these.
    let mut over_budget = budget(None);
    over_budget.rules.max_fee = 51;
    let mut no_reserve = budget(None);
    no_reserve.rules.min_retained = 0;
    let mut changed = vec![over_budget, no_reserve];
    for opening in [
        refundable_payment(A, B, DEADLINE, 5),
        timelocked_vault(A, DEADLINE, 5),
        recurring(),
        vesting(),
    ] {
        let mut limits = vec![opening.clone(); 4];
        limits[0].rules.min_retained += 1;
        limits[1].rules.max_payout += 1;
        limits[2].claim_recipient = other;
        limits[3].recovery_recipient = other;
        changed.extend(limits);
    }
    // The fee of these two is also their reserve.
    for opening in [recurring(), vesting()] {
        let mut fee = opening;
        fee.rules.max_fee += 1;
        changed.push(fee);
    }
    // A schedule that never starts before its deadline.
    let mut expired = recurring();
    expired.deadline = 0;
    changed.push(expired);
    for opening in changed {
        assert_eq!(named(&opening), (None, None), "{opening:?}");
    }
}
