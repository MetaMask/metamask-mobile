# US Card migration — 8.25.0 UAT and rollout

Production `cardUsMigration` stays `{ enabled: false, minimumVersion: "8.25.0" }` until the approved rollout. Turn it off later with `enabled: false`. Do not move the dates to disable it.

Enable US Money funding and `cardUsMigration` together, on a day in the week of 18 January 2027 that is not a Monday. Target merge is 5–6 January so the 7 January RC ships with the flag off.

## Flag

| Field            | Soft                                                           | Forced                              |
| ---------------- | -------------------------------------------------------------- | ----------------------------------- |
| `enabled`        | `true`                                                         | `true`                              |
| `minimumVersion` | `8.25.0`                                                       | `8.25.0`                            |
| `startDate`      | rollout instant                                                | unchanged                           |
| `endDate`        | Liz's 25 January 2027 cutoff, with the confirmed time and zone | the same instant starts forced mode |

Local override while the remote flag is absent does not turn the feature on: a missing or inverted schedule stays off. `MM_CARD_US_MIGRATION_ENABLED=true` only applies when the remote flag is missing, and the default flag has no dates, so it stays off.

UK `cardUkMigration` is unchanged. Both flags can be active; each applies only to its country.

## What to verify on 8.25

iOS and Android, signed in and signed out, including `card-home` deep links, a second device, and a reinstall.

- Flag off: no US sheet, banner, or sign-in change. UK soft and forced still behave as they do today.
- Soft: red Card Home banner, sheet, attention dot, and Update tag. The current card still works, including Manage.
- Forced, at `endDate`: red banner titled "Update required to continue". Legacy Manage is hidden. The old card is not usable for the restricted actions.
- Copy includes "Your current MetaMask Card will stop working on January 25, 2027." No provider name and no Orange branding. The third step is the Money account, not USDC on Base.
- Baanx-only, US country, flag on, US Money configured, links loaded: sheet. Dismiss returns to the current US sign-in. No Baanx contact prefill when the user is signed out.
- No links: today's sign-in. After login, links are read again.
- Unknown country, or links unavailable: no US prompt.
- Active Immersve link, even unverified: no prompt on this device or another. Onboarding Immersve link: resume on the primary Money account, no UK wallet search and no USDC approval.
- A newer active Baanx link does not beat an Immersve onboarding or active link.
- Interrupted KYC can be resumed. A failed or duplicate card creation does not issue a second card. A declined wallet proof does not retry creation.
- Closure is requested once, only after a card is confirmed, when a Baanx session exists and either the Baanx link is still open or card-api has closed it and marked it migrated to Immersve. An expired Baanx access token is refreshed before that request. A failed refresh or closure is logged and the migration still finishes, which signs out of Exodus so this visit does not ask again. A missing session, or a refresh token that can no longer be used, still finishes issuance. A plain US sign-up does not close Baanx. Card-api closes the stored Baanx link only when the Immersve link is active and wallet-verified.
- `Card Viewed` with `screen=MIGRATION_UPDATE_SHEET`. `Card Home Viewed` with `provider=immersve`, including a same-screen change among `PROVISIONING_CARD`, `UNFUNDED`, and `VERIFIED`, and no duplicate when the balance refreshes in the same state.

## Still to confirm before go / hold

- Liz: whether `POST /v1/user/closure` is what sends the unclaimed-rewards push, and the 25 January cutoff time and zone. US now calls that endpoint only after the new card exists. UK still calls it on Continue.
- Baanx follow-up for someone who issues a card with no Baanx session. The app cannot close the account without tokens.
- Sandra / Immersve: whether US KYC needs a state. The app sends the country (`US`), not `US-XX`.
- Sandra: final Money-account wording. The strings in `en.json` are the working copy.
- Record Mixpanel, US terms, and the Baanx environment during the 14 January pass. Orange and MFA are not blockers.
