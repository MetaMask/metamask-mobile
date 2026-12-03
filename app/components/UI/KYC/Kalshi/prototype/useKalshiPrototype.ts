// PROTOTYPE-DO-NOT-MERGE
import { useMemo, useSyncExternalStore } from 'react';
import { isPrototypeErrorScenarioId } from './prototypeErrorScenarios';
import {
  getKalshiPrototypeRuntime,
  isKalshiPrototypeActive,
  subscribeToKalshiPrototype,
  type PrototypeRuntimeState,
} from './prototypeRuntime';

/**
 * The prototype's runtime state, reactively. Screens read it to decide what
 * the fakes are showing. An error scenario id that no longer exists (the
 * runtime keeps it in memory across a hot reload that renames entries) reads
 * as none, so the screens fall back to the regular card and flow.
 *
 * @returns The current runtime state.
 */
export const useKalshiPrototypeRuntime = (): PrototypeRuntimeState => {
  const runtime = useSyncExternalStore(
    subscribeToKalshiPrototype,
    getKalshiPrototypeRuntime,
  );
  return useMemo(
    () =>
      runtime.errorScenario === null ||
      isPrototypeErrorScenarioId(runtime.errorScenario)
        ? runtime
        : { ...runtime, errorScenario: null },
    [runtime],
  );
};

/**
 * Whether the prototype is on, reactively.
 *
 * @returns Whether the prototype is active.
 */
export const useKalshiPrototypeActive = () => {
  useKalshiPrototypeRuntime();
  return isKalshiPrototypeActive();
};
