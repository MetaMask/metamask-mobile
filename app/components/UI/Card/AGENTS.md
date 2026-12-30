# Card agent instructions

These instructions apply under `app/components/UI/Card/` and `app/core/Engine/controllers/card-controller/`.

## Orange work: start here

For anything that touches Orange, the Money Account as a funding source, or cashback, read in this order:

1. The [decision log](https://consensyssoftware.atlassian.net/wiki/spaces/CARD/pages/402268684339) (internal), live through the Atlassian MCP. If you can't open it, say so and stop.
2. The Jira ticket.
3. The open Card pull requests here and in the card-api repository.

## Sources of truth

1. The newest _decided_ entry in the decision log
2. The rule pages it links to
3. The Jira ticket, for scope and acceptance criteria
4. Code and tests, for what is implemented today

When two disagree, name both and ask before coding. Never build an entry that is only _proposed_, or anything the log marks as on hold.

## This repository is public

- Cite decision log entries by ID in pull requests, commits and comments. Don't paste the rule.
- Never write rates under discussion, budgets, partner terms, launch dates or unannounced features in code comments,
  fixtures, pull requests or docs.

## Where things are

- `selectors/featureFlagController/card/read.ts` (under `app/`): `readCardOrangeAdmission`, the remote-flag gate per provider.
- `card-controller/cardOrangeWork.ts`: `mayStartCardOrangeWork`, which combines the action with card-api's fresh answer.
- `card-controller/services/CardService.ts`: the card-api client.
- `card-controller/providers/`: one file per card provider. Provider differences stay there, not in components.

## Rules for Orange code

- New Orange behavior needs both the remote flags and a fresh card-api admission. A missing answer means closed.
- Closing a gate stops new work only. Servicing, history and refunds of an existing card keep working.
- card-api decides which funding source an Immersve card should use. Don't add client logic that picks one.
- `CardOrangeWork.BoostOptIn` is an old name. Follow the decision log, not the identifier.
- A response from card-api that a screen depends on needs a test against the shared example payload.
