# App lifecycle

One normalized app lifecycle signal for React Native and non-React code. Owned by `@MetaMask/mobile-platform`.

The capability owns a shared `AppState` subscription. Use `#app/platform/lifecycle` to read or subscribe to app lifecycle state in new code.

## Public API

```ts
import {
  getAppLifecycleState,
  subscribeAppLifecycle,
  useAppLifecycleState,
  useOnAppForeground,
  useOnAppBackground,
} from '#app/platform/lifecycle';

type AppLifecycleState = 'active' | 'background' | 'inactive';
```

### `getAppLifecycleState()`

Returns the current normalized state synchronously. Works in any JS context, including outside React.

### `subscribeAppLifecycle(listener)`

```ts
const unsubscribe = subscribeAppLifecycle(({ previous, current }) => {
  // previous !== current. Intermediate inactive transitions are emitted as-is.
});
```

On module load, the capability seeds its state from `AppState.currentState` and attaches one `AppState.addEventListener('change', ...)` for the process lifetime. It tracks changes even when there are no subscribers. If the initial state is `background`, the next transition to `active` counts as a resume. The capability has no history from before module load.

Listeners are isolated for synchronous exceptions: a throwing listener is logged and does not prevent the remaining listeners from running. Async listeners must handle their own rejections. Repeated reports of the same state produce no event. There is no synthetic launch event; code that must run on mount uses `useEffect`.

### Hooks

```ts
const state = useAppLifecycleState();

useOnAppForeground(() => {
  // refetch, reconnect, resume timers...
});

useOnAppBackground(() => {
  // pause timers, lock the app, disconnect sockets...
});
```

- `useAppLifecycleState()` returns the normalized state and re-renders on change. The snapshot is always available from first render.
- `useOnAppForeground(handler)` runs when the app becomes `active` after being in `background`, including through an intermediate `inactive`. It does not run on mount or after an interruption that never entered `background`.
- `useOnAppBackground(handler)` runs once when entering `background` from `active` (including through an intermediate `inactive`). Repeated `background` reports and `background -> inactive -> background` without returning to `active` are ignored.

## Normalized states

| React Native `AppState` value       | Normalized state |
| ----------------------------------- | ---------------- |
| `active`                            | `active`         |
| `background`                        | `background`     |
| `inactive`                          | `inactive`       |
| `null` / `unknown` (pre-bridge)     | `active`         |
| `extension` (iOS extension process) | `active`         |

`null` and `unknown` are React Native's pre-bridge values. They normalize to `active` so the snapshot is always a usable state.

## Transition table

| Platform    | Event                                | Change                                 | `useOnAppForeground` | `useOnAppBackground` |
| ----------- | ------------------------------------ | -------------------------------------- | -------------------- | -------------------- |
| iOS         | Control Center / system alert        | `active -> inactive`                   | no                   | no                   |
| iOS         | app leaves foreground                | `inactive -> background`               | no                   | yes                  |
| iOS         | interruption ends without background | `inactive -> active`                   | no                   | no                   |
| iOS         | app returns via inactive             | `background -> inactive -> active`     | once, on `active`    | no                   |
| iOS/Android | app returns directly from background | `background -> active`                 | yes                  | no                   |
| Android     | app leaves foreground                | `active -> background`                 | no                   | yes                  |
| iOS         | app peeks and returns to background  | `background -> inactive -> background` | no                   | no                   |
| both        | duplicate state report               | no event                               | no                   | no                   |

Entering `inactive` does not fire either hook. A subsequent `active` fires the foreground hook only if the app entered `background` since it was last `active`. Symmetrically, entering `background` fires the background hook only once until the app returns to `active`.

## Testing

Unit tests drive the capability through its test helpers and assert on the public API. Feature tests should use the fake driver in `testUtils.ts` instead of mocking `react-native`'s `AppState`:

```ts
import { createFakeAppLifecycle } from '#app/platform/lifecycle/testUtils';

const lifecycle = createFakeAppLifecycle();

beforeEach(() => {
  lifecycle.reset('active');
});

it('refetches on resume', () => {
  // render the component under test after reset()
  lifecycle.background();
  lifecycle.foreground(); // emits background -> active
  expect(fetchMock).toHaveBeenCalled();
});
```

The driver exposes `emit(state)`, `background()`, `foreground()`, `inactive()`, `reset(initialState?)`, and `getState()`. Call `reset()` before mounting components so subscriptions start from the desired state and no stale listeners remain.

The fake driver wraps `resetAppLifecycleForTests` (clears subscribers, sets the state) together with the transition emitter. Those helpers are not exported from the public entrypoint; production code must not reset the lifecycle.

## Out of scope

This capability is the OS lifecycle signal only. Feature behaviour stays with its owner: refetch/reconnect/pause/app-lock policies, `App Opened` / deeplink analytics (`AppStateEventListener`), and domain lifecycle flows (Perps, Ramps, orders, deposits).
