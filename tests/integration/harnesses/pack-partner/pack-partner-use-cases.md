# Pack Partner test coverage

| Flow                                               | Primary owner                | Observable outcome                                                                                                                        |
| -------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare and sign                                   | Provider unit tests          | The requested quantity, amount, distinct identifiers, memo, mint and fresh sale terms match the user's intent before a signature.         |
| Signed purchase, lost submission response, restart | Controller integration       | The persisted controller contains onboarding only. A fresh session recovers the API receipt with GET and the Snap is never invoked again. |
| Indexed purchase selected for opening              | Controller integration       | Mobile posts the public pack ID. An eligible pack opens without another purchase or signature.                                            |
| Pending opening, NFT delivery, Turbo or refund     | Provider unit tests          | A single opening command is followed by reads. Only a delivered NFT is hydrated; an actual payout or refund has its own outcome.          |
| Wallet resets during signing                       | Provider unit tests          | A late signature is never submitted.                                                                                                      |
| Offline collection and cache isolation             | Data-service integration     | Only a complete snapshot replaces the prior wallet snapshot; reset clears the wallet's locally cached reads.                              |
| Idempotent admission and reconciliation            | Collectibles API integration | The operation is durable before forwarding signed bytes; a replay cannot cause a second broadcast.                                        |
| Solana signing                                     | Solana Snap                  | Chain instructions, mint, fees and settlement satisfy the reviewed terms.                                                                 |
