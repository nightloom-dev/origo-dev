//! The application contracts of the network, recognised exactly.
//!
//! The parameters are read from the opening, the network's own constructor builds the contract again, and the two must be
//! equal in every field. There is no notion of a similar contract.

use noid_tx::experimental_object::ObjectOpening;
use noid_tx::experimental_object::applications::{
    self, PeriodBudget, RecurringPayment, TrancheVesting,
};
use noid_tx::experimental_object::integer_program::unpack_state;
use noid_tx::experimental_object::policy::ANY_PAYOUT_RECIPIENT;

pub(crate) struct Template {
    pub name: &'static str,
    /// The first block at which one key can take everything, when there is one such block.
    pub unlock_height: Option<u64>,
}

pub(crate) fn recognise(opening: &ObjectOpening) -> Option<Template> {
    let claim = opening.claim_authority;
    let recovery = opening.recovery_authority;
    let deadline = opening.deadline;
    let rules = opening.rules;
    let recipient = (rules.modes & ANY_PAYOUT_RECIPIENT == 0).then_some(opening.claim_recipient);
    let immediate = |step: usize| opening.program[step][1].0 as u64;
    // Calls move the counters of a program, so it is compared with the state the file has now.
    let now = |built: ObjectOpening| built.successor(opening.state) == *opening;
    // The counters must also be ones that calls can leave behind: the program trusts them, so a wrong one lifts its
    // limits. A call before the deadline schedules at most a period past the last such block. Call these only after the
    // constructor accepted the terms, which rules out overflow.
    let [counter, next] = unpack_state(opening.state);
    let in_reach = |period: u64| next <= deadline - 1 + period;
    // Before the first call a schedule still holds its first due height, which is before the deadline.
    let scheduled = |built: ObjectOpening| {
        now(built) && in_reach(immediate(3)) && (counter > 0 || next < deadline)
    };
    // The first due height of a schedule lives only in the counters. Any height before the deadline builds the same
    // program.
    let any_start = 0;

    // The payee may take everything at once and the payer from the expiry on: no single block.
    let name =
        if applications::refundable_payment(recovery, claim, deadline, rules.max_fee) == *opening {
            return Some(Template {
                name: "refundable_payment",
                unlock_height: None,
            });
        } else if applications::timelocked_vault(claim, deadline, rules.max_fee) == *opening {
            "timelocked_vault"
        } else if applications::allowance_wallet(
            claim,
            recovery,
            recipient,
            deadline,
            rules.max_fee,
            rules.max_payout,
            rules.min_retained,
        ) == *opening
        {
            "allowance_wallet"
        } else if applications::period_budget_wallet(
            claim,
            recovery,
            recipient,
            PeriodBudget {
                start_height: immediate(0),
                period_blocks: immediate(4),
                budget: immediate(3),
                recover_at: deadline,
                max_fee: rules.max_fee,
                max_payout: rules.max_payout,
                min_retained: rules.min_retained,
            },
        )
        .is_ok_and(|built| now(built) && counter <= immediate(3) && in_reach(immediate(4)))
        {
            "period_budget"
        } else if applications::recurring_payment(
            recovery,
            claim,
            RecurringPayment {
                first_due_height: any_start,
                period_blocks: immediate(3),
                payment: immediate(1),
                recover_at: deadline,
                max_fee: rules.max_fee,
            },
        )
        .is_ok_and(scheduled)
        {
            "recurring_payment"
        } else if applications::tranche_vesting(
            claim,
            TrancheVesting {
                first_unlock_height: any_start,
                period_blocks: immediate(3),
                tranche_amount: immediate(1),
                mature_at: deadline,
                max_fee: rules.max_fee,
            },
        )
        .is_ok_and(scheduled)
        {
            "tranche_vesting"
        } else {
            return None;
        };
    // Whatever the limits before it, from the deadline on the remainder leaves in one call.
    Some(Template {
        name,
        unlock_height: Some(deadline),
    })
}
