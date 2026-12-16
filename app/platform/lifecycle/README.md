# App lifecycle

One normalized app lifecycle signal for React Native and non-React code. Owned by `@MetaMask/mobile-platform`.

The capability owns the only `AppState` subscription. Consumers never import `AppState` from `react-native` directly; read the state or subscribe through `#app/platform/lifecycle`.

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
type AppForegroundReason = 'cold-start' | 'resume';
```

### `getAppLifecycleState()`

Returns the current normalized state synchronously. Works in any JS context, including outside React.

### `subscribeAppLifecycle(listener)`

```ts
const unsubscribe = subscribeAppLifecycle(({ previous, current, reason }) => {
  // reason is 'resume' for background -> active, and 'cold-start' for
  // the synthetic initial event. Other state changes omit reason.
});
```

One shared `AppState.addEventListener('change', ...)` is attached when the first subscriber registers and removed when the last subscriber unsubscribes. Listeners are isolated: a throwing listener is logged and does not prevent the remaining listeners from running. A listener subscribed before the app has first entered background receives a synchronous `cold-start` event (`previous: 'active'`, `current: 'active'`, `reason: 'cold-start'`); once the app has entered background, no subscriber receives `cold-start`.

### Hooks

```ts
const state = useAppLifecycleState();

useOnAppForeground((reason) => {
  if (reason === 'resume') {
    // refetch, reconnect, resume timers...
  }
});

useOnAppForeground(
  (reason) => {
    // Also runs with 'cold-start' on launch.
  },
  { includeColdStart: true },
);

useOnAppBackground(() => {
  // pause timers, lock the app, disconnect sockets...
});
```

- `useAppLifecycleState()` returns the normalized state and re-renders on change. The snapshot is always available from first render, without a cold-start subscription.
- `useOnAppForeground(handler, options)` runs on `resume` (`background -> active`). `inactive -> active` is a state change only and does not call `handler`. `includeColdStart` defaults to `false`; set it to `true` to also receive `cold-start`. Cold start is only delivered while the app has not entered background since process start.
- `useOnAppBackground(handler)` runs when entering `background` from `active` or `inactive`. Repeated `background` reports are ignored.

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

| Platform    | Event                         | Change                                     | `useOnAppForeground` | `useOnAppBackground` |
| ----------- | ----------------------------- | ------------------------------------------ | -------------------- | -------------------- |
| both        | initial active / cold start   | `active -> active`, `reason: 'cold-start'` | opt-in only          | no                   |
| iOS         | Control Center / system alert | `active -> inactive`                       | no                   | no                   |
| iOS         | app leaves foreground         | `inactive -> background`                   | no                   | yes                  |
| iOS         | app switcher bounce           | `inactive -> active`                       | no                   | no                   |
| iOS/Android | app returns from background   | `background -> active`, `reason: 'resume'` | yes (`resume`)       | no                   |
| Android     | app leaves foreground         | `active -> background`                     | no                   | yes                  |
| both        | duplicate state report        | no event                                   | no                   | no                   |

`inactive` is state only: it is neither a foreground nor a background signal. Do not treat `inactive -> active` as a resume (it fires for Control Center, system alerts, biometric sheets, and app switcher transitions). Entering `background` from either `active` or `inactive` is a background event.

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
  lifecycle.foreground(); // emits background -> active with reason 'resume'
  expect(fetchMock).toHaveBeenCalled();
});
```

The driver exposes `emit(state)`, `background()`, `foreground()`, `inactive()`, `reset(initialState?)`, and `getState()`. Call `reset()` before mounting components so subscriptions start from the desired state and no stale listeners remain.

Call `resetAppLifecycleForTests()` from `#app/platform/lifecycle` in tests that exercise the module directly; it removes the shared listener, clears subscribers, and resets the cold-start phase. The fake driver wraps this helper together with the transition emitter.

## Out of scope

This capability is the OS lifecycle signal only. Feature behaviour stays with its owner: refetch/reconnect/pause/app-lock policies, `App Opened` / deeplink analytics (`AppStateEventListener`), and domain lifecycle flows (Perps, Ramps, orders, deposits).
