# Pack Partner execution provider

The provider orchestrates current purchase, opening/reveal and buyback sessions.
It calls `CollectiblesApiCommands` directly: financial commands never use read
cache/retry policies. The API owns durable receipts; only the current session is
projected into provider state. The Snap validates and signs transactions.

The caller injects state access, Snap requests and query invalidation. Controller
and Engine activation follow in the next stacked PR. No UI, toast or Social
behavior is required to exercise the provider.

API responses are trusted. Account changes or wallet reset while a command is
pending are unsupported. Signed bytes and reveal state stay in memory.

Mobile owns the approved purchase quantity (default: one). `generatePack()`
requires a positive safe integer and keeps only the first requested number of
transactions, in API order, before creating operations or batch memos. Surplus
transactions never enter the session, including its completion and recovery paths.
An invalid quantity returns `CONFIGURATION_ERROR`; fewer transactions than requested
returns `INVALID_RESPONSE`. Both errors occur before state changes or signing.
The Snap continues to validate each transaction independently.

## Failure recovery

HTTP 429, 408 and 5xx failures remain recoverable without automatically replaying
financial commands. Once an opening command has been attempted, further calls
read its outcome; this also covers a lost response or a failed card-details read.
A changed buyback amount returns `OFFER_CHANGED` before signing so the user can
review the new offer. The Snap still enforces the approved amount. Raw NFT
metadata is excluded from session state.

## Validation

Provider tests exercise command deduplication, settlement and buyback outcomes
with the API/Snap boundary mocked. Snap adapter tests verify the signing request
contract; operation-helper tests cover session transitions and receipt handling.
Batch tests use deferred promises to verify four concurrent payment/opening lanes,
continued settlement of accepted payments after a signing rejection, deduplication
and error propagation. Network helper tests cover mainnet/devnet and unsupported
identities. These isolated provider tests need neither screens nor Engine wiring,
which arrives in 6.4; API and Snap calls are mocked.
