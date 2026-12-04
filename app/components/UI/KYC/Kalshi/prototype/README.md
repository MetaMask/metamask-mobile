# Kalshi prototype (do not merge)

A dev-only build of the Kalshi identity flow with a faked backend, for engineers to build the real flow on top of. Every file here starts with `PROTOTYPE-DO-NOT-MERGE` and nothing runs outside `__DEV__`.

## Run it

Developer options > **Open Kalshi prototype**. That screen lets you start a scenario, resolve a pending review, simulate failures and reset. Verification codes are always `000000`.

## Error scenarios

Open Kalshi prototype > **Error scenarios** lists the KYC failure-reasons board's scenarios (Figma `6QSgmsL8pDFWqNd7of3cKr`, board `77:497`, SLE-25), with Ali Forrest's copy (3 Dec), mapped to how idOS reports results: rows 05 to 11 are the fixable `retry` results, one per retry reason (rows 06, 08 and 09 split by code where the copy differs), and row 04 is the final `rejected` result that every failure code leads to, with no reason shown. Board rows 01 to 03 were driven by failure codes and are gone. Push copy per tone lives in `prototypeErrorScenarios.ts` and isn't rendered. Picking a row opens Predictions with that row's card; the card opens the row's screen (the board's universal template), and its buttons lead to stubs named after the views they stand in for (`Stub: KP21 ...`). Row 05 (`edd_required`) is a flag, not an action (idOS), so on its own it shows the universal view with the generic fallback copy, then the restart stub. **Clear error scenario** goes back to the get-started card.

The rows, codes, copy and destinations live in [`prototypeErrorScenarios.ts`](./prototypeErrorScenarios.ts), with each row's Figma lane node in `boardNode`. The screen body shows the row's first code.

## Find a screen from Paper

The designs live on the [Kalshi real-screens page](https://app.paper.design/file/01M78EE7WQ41JDTCG688FYYEJ6/p-4-2). Each screen there has an ID tag above its caption (`KP-01`, `KP-02`, ...), and its layer is named after that ID.

[`prototypeScreens.ts`](./prototypeScreens.ts) maps every ID to:

- `paperNode`: the Paper node of the screen (the last part of a Paper node link)
- `file`: the file that renders it (`null` for system UI the prototype doesn't build, like push notifications)
- `reach`: the scenario and steps that show it in the prototype

So from a Paper link, search `prototypeScreens.ts` for the node ID or the `KP-` ID. Prototype screen files also name their IDs in a comment at the top.

Screens marked "Reused from VBA" on the board render the shared VBA views under `app/components/UI/KYC/Views/`; the prototype only feeds them fake data.

## Keep it in step

When a screen is added, removed or moved on the board, or a screen file changes, update `prototypeScreens.ts` and the ID tag on the board in the same change.
