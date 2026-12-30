# Card use-case matrix

| ID               | Use case                                                                                                                        | U     | I     | CV    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----- | ----- | ----- |
| CARD-LINK-DUAL   | Admitted new link approves both vaults from one funded source, without a confirmation prompt                                    |       | **✓** |       |
| CARD-LINK-OTHER  | The only source on the other vault is reused and both vaults are approved; its spender is checked against that source's channel |       | **✓** |       |
| CARD-LINK-EITHER | Either vault funding row hides the link prompt                                                                                  |       |       | **✓** |
| CARD-LINK-SINGLE | A closed admission, a revoke, or one target stays on the existing approval                                                      | **✓** |       |       |
| CARD-LINK-OUTAGE | An unavailable positions read reuses a source or skips creation                                                                 |       | **✓** |       |
| CARD-LINK-SPEND  | A reported spender that disagrees with the funded channel submits no approval                                                   |       | **✓** |       |
