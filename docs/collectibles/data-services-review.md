# Collectibles data-service review

- Check catalogue eligibility, history, card values and receipt status against the [API contracts](data-sources.md).
- Verify rows and balances from the last complete collection remain available offline, are isolated by wallet and network, and disappear on wallet reset.
- Verify the signed intent matches the review. For a lost submission response and app restart, assert that recovery reads the original server receipt without submitting again.
- Exercise query invalidation through the real Messenger bridge. Static fixture clients only return examples and have no behavioral tests.
- Test scrolling and presentation separately from indexed reads. The [recent openings tests](recent-openings.md) cover pause, resume, limits and foreground polling.
