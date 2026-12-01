import { MfaFlowError } from './errors';
import { createMfaFlow } from './flow';
import type { MfaFlow, MfaFlowOptions, MfaFlowResult } from './types';

let activeFlow: MfaFlow | undefined;
let activeKey: string | undefined;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

const getKey = ({ reason, request }: MfaFlowOptions) =>
  JSON.stringify([reason.operation, request]);

/**
 * Starts an MFA flow, or joins the pending one when it is the same request
 * for the same `reason.operation`. Only one flow runs at a time.
 *
 * @param options - The flow to start.
 * @returns The flow's result.
 */
export const startMfaFlow = (
  options: MfaFlowOptions,
): Promise<MfaFlowResult> => {
  if (activeFlow) {
    return activeKey === getKey(options)
      ? activeFlow.result
      : Promise.reject(new MfaFlowError('flow_in_progress'));
  }

  const flow = createMfaFlow(options);
  activeFlow = flow;
  activeKey = getKey(options);
  const clear = () => {
    if (activeFlow === flow) {
      activeFlow = undefined;
      activeKey = undefined;
      notify();
    }
  };
  flow.result.then(clear, clear);
  notify();
  // `start` never rejects: failures settle `flow.result`, returned below.
  flow.start().catch(() => undefined);
  return flow.result;
};

export const getActiveMfaFlow = (): MfaFlow | undefined => activeFlow;

export const subscribeToActiveMfaFlow = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Waits for a flow for `operation`, started after this call, to succeed.
 * Failed flows are skipped, so a retry can still succeed.
 *
 * @param operation - The verification reason to wait for.
 * @returns A promise that resolves on success and rejects on `stop`.
 */
export const waitForMfaFlowSuccess = (operation: string) => {
  let stop: () => void = () => undefined;
  const promise = new Promise<void>((resolve, reject) => {
    const watched = new Set<MfaFlow>(activeFlow ? [activeFlow] : []);
    let unsubscribe: () => void = () => undefined;
    const settle = (outcome: () => void) => {
      unsubscribe();
      outcome();
    };
    const watch = () => {
      const flow = activeFlow;
      if (!flow || watched.has(flow) || flow.reason.operation !== operation) {
        return;
      }
      watched.add(flow);
      flow.result.then(
        () => settle(resolve),
        () => undefined,
      );
    };
    unsubscribe = subscribeToActiveMfaFlow(watch);
    stop = () =>
      settle(() => reject(new Error('Stopped waiting for MFA verification')));
  });
  return { promise, stop };
};
