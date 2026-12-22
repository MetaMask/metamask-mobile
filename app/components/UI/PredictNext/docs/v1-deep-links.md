# V1 Predict deep links

`handlePredictUrl` (`app/core/DeeplinkManager/handlers/intent/`) is a thin parser. It hands the part of a `/predict` URL after the action to the PredictNext entry point, which parses it into a Predict intent (`parsePredictLink`), resolves the intent against the Active Venue (`resolvePredictLinkFromStore`), and returns the app navigation. Resolution goes through `resolvePredictIntent`, the same resolver entry actions use. The handler adds no routing of its own.

## Link vocabulary

| Link                                                            | Polymarket active (legacy)                                                      | Kalshi active (next)                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `?market=<id>`, `?marketId=<id>`                                | Legacy market details, as before                                                | Market unavailable                                           |
| `/predict`, `?tab=`, `?q=`/`?query=`                            | Legacy market list, as before                                                   | PredictNext Home                                             |
| `?feed=<generic id>&tab=&filter=` (`popular-today` to Trending) | Legacy generic feed while `predictHomeRedesign` is on, else the list, as before | PredictNext Home                                             |
| `?venue=polymarket&market=<id>` (or `&event=<id>`)              | Legacy market details                                                           | Market unavailable                                           |
| `?venue=polymarket` + list params                               | As the unmarked list link                                                       | Market unavailable                                           |
| `?venue=kalshi&event=<ticker>`                                  | Market unavailable                                                              | PredictNext Event                                            |
| `?venue=kalshi&feed=<Feed Screen>&tab=<tab>`                    | Market unavailable                                                              | PredictNext Feed Screen (unknown screen: Market unavailable) |
| `?venue=kalshi`                                                 | Market unavailable                                                              | PredictNext Home                                             |
| `?venue=kalshi&market=<ticker>`                                 | Market unavailable                                                              | Market unavailable (no market-to-Event lookup)               |
| `?venue=<anything else>`                                        | Market unavailable                                                              | Market unavailable                                           |

"Market unavailable" is the legacy `PredictModals` to `PredictMarketUnavailable` sheet. It opens over whatever was on screen and closes back to it.

## Rules

- **An unmarked entity link is Polymarket-origin.** A V1 `market` or `marketId` is a Polymarket market whichever Venue is active, even when it looks like a Kalshi ticker. Never guess the Venue from an identifier.
- **The `venue=` marker never overrides the Active Venue.** `venue=` only states which Venue the link's identifiers belong to. A link marked for an inactive Venue gets the bounded not-found sheet. It never switches the Venue, changes the Venue Selection Preference, or looks up the identifier under the other Venue.
- **No fallback on a mismatch.** A mismatch, an unknown Venue, or an unknown Feed Screen never opens another Event, a feed, Home, or another Venue's screen.
- **No indefinite loading.** While the Active Venue resolves at cold start, the link waits at most `PREDICT_LINK_VENUE_WAIT_MS` (5 seconds; `PredictVenueController` latches a default within 3 seconds). After that wait, an unmarked list link takes the legacy market list, which the root router hands to the Active Venue's stack, and never opens a legacy generic feed screen because PredictNext has none. Any other link still unresolved gets the not-found sheet. An Event that is not found or fails to load shows the Event screen's error state, never a spinner.
- **A V1 list link is Venue-neutral.** Its `feed`, `tab`, `filter`, and `q` values name Polymarket categories, so on a PredictNext Venue it opens Home.

## Attribution

Every intent carries the link's entry point, built from `origin` (`deeplink` by default) with `_<utm_source>` appended when the link has a different `utm_source`, such as `deeplink_twitter` or `carousel_braze`. Legacy screens receive it as `entryPoint` and report it as `entry_point`. `DEEP_LINK_USED` keeps reporting every `utm_*` parameter unchanged.

PredictNext Event, Feed, and Home routes do not accept an entry point yet, so a Kalshi landing carries it in its intent and drops it at the route until Venue-aware attribution lands.

## Open launch conflict for cross-Venue links

V1 links name a Venue's own identifiers, so a link opens its entity only while that Venue is active. A Polymarket campaign link (`?market=23246`) opened by a US user whose Active Venue is Kalshi lands on "Market unavailable" because there is no cross-Venue reference to resolve it. While Polymarket is active, every existing link behaves as before.

The Kalshi deep-linking launch epic (`PRED-1294`) states two goals that conflict with this V1 behavior:

1. **No broken campaign links.** Existing `market` and `marketId` links continue to resolve (~68.7K Predict deep link opens per 30 days), and a link never lands on a screen belonging to a Venue the user cannot use.
2. **Fallback ladder.** Where an exact counterpart does not exist for a user's Venue, resolution degrades to the most specific relevant screen (market or event, sport or category, feed, then Predict home), recorded in analytics and explained in the UI.

V1 forbids that fallback. Until cross-Venue references land, a Polymarket market link opened by a Kalshi-active user stops at "Market unavailable". Product must decide whether that is acceptable for the Kalshi launch cohort or whether cross-Venue references and the fallback ladder must ship before Kalshi rolls out to users receiving Polymarket campaigns.

Cold-start OS link dispatch verification belongs to the deep-linking launch track (`PRED-1164`, `PRED-1294`) and is not claimed here.
