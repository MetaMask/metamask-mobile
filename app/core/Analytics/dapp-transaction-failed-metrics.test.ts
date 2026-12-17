import type { AnalyticsTrackingEvent } from '@metamask/analytics-controller';
import {
  classifyNonEvmTransactionError,
  isNonEvmTransactionErrorEnvelope,
  isNonEvmTransactionMethod,
  trackNonEvmDappTransactionFailed,
} from './dapp-transaction-failed-metrics';

const SCOPE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const ORIGIN = 'https://dapp.example';

function createMockedMessenger(): {
  messenger: {
    call: (
      action: 'AnalyticsController:trackEvent',
      event: AnalyticsTrackingEvent,
    ) => void;
  };
  call: jest.Mock;
} {
  const call = jest.fn();
  const messenger = {
    call: call as unknown as (
      action: 'AnalyticsController:trackEvent',
      event: AnalyticsTrackingEvent,
    ) => void,
  };
  return { messenger, call };
}

describe('classifyNonEvmTransactionError', () => {
  it('classifies a 4001 rejection as confirmation with user_rejected', () => {
    expect(
      classifyNonEvmTransactionError({ code: 4001, message: 'Rejected' }),
    ).toStrictEqual({
      failurePhase: 'confirmation',
      errorCode: 'user_rejected',
    });
  });

  it('classifies a 4001 rejection as confirmation even when tagged with a different phase', () => {
    expect(
      classifyNonEvmTransactionError({
        code: 4001,
        data: { failurePhase: 'broadcast', errorCode: 'sequence_conflict' },
      }),
    ).toStrictEqual({
      failurePhase: 'confirmation',
      errorCode: 'user_rejected',
    });
  });

  it('uses a tagged failure phase and the stringified code', () => {
    expect(
      classifyNonEvmTransactionError({
        code: -32000,
        data: { failurePhase: 'broadcast' },
      }),
    ).toStrictEqual({
      failurePhase: 'broadcast',
      errorCode: '-32000',
    });
  });

  it('uses the tagged error code when it is a string', () => {
    expect(
      classifyNonEvmTransactionError({
        code: -32000,
        data: { failurePhase: 'snap_rpc', errorCode: 'insufficient_funds' },
      }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'insufficient_funds',
    });
  });

  it('falls back to snap_rpc for an untagged error', () => {
    expect(
      classifyNonEvmTransactionError({ code: -32000, message: 'boom' }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: '-32000',
    });
  });

  it('falls back to snap_rpc for an invalid tagged phase', () => {
    expect(
      classifyNonEvmTransactionError({
        code: -32000,
        data: { failurePhase: 'not_a_phase' },
      }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: '-32000',
    });
  });

  it('classifies untagged method not found errors as validation', () => {
    expect(classifyNonEvmTransactionError({ code: -32601 })).toStrictEqual({
      failurePhase: 'validation',
      errorCode: '-32601',
    });
  });

  it('classifies untagged invalid params errors as validation', () => {
    expect(
      classifyNonEvmTransactionError({
        code: -32602,
        message: 'No available account found for request.',
      }),
    ).toStrictEqual({
      failurePhase: 'validation',
      errorCode: '-32602',
    });
  });

  it('uses unknown when the error has no code', () => {
    expect(classifyNonEvmTransactionError(new Error('boom'))).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'unknown',
    });
  });

  it('falls back to snap_rpc and unknown for a missing error', () => {
    expect(classifyNonEvmTransactionError(undefined)).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'unknown',
    });
  });

  it('uses unknown when the code is an object', () => {
    expect(
      classifyNonEvmTransactionError({ code: { reason: 'boom' } }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'unknown',
    });
  });

  it('uses a string code as the error code', () => {
    expect(
      classifyNonEvmTransactionError({ code: 'snap_error' }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'snap_error',
    });
  });

  it('uses unknown when the code is an empty string', () => {
    expect(classifyNonEvmTransactionError({ code: '' })).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'unknown',
    });
  });

  it('classifies an SEP-43 error envelope like a thrown error', () => {
    expect(
      classifyNonEvmTransactionError({
        code: -32000,
        data: { failurePhase: 'broadcast', errorCode: 'sequence_conflict' },
      }),
    ).toStrictEqual({
      failurePhase: 'broadcast',
      errorCode: 'sequence_conflict',
    });
  });
});

describe('isNonEvmTransactionMethod', () => {
  it('returns true for the transaction methods', () => {
    expect(isNonEvmTransactionMethod('signTransaction')).toBe(true);
    expect(isNonEvmTransactionMethod('signAndSendTransaction')).toBe(true);
    expect(isNonEvmTransactionMethod('signPsbt')).toBe(true);
    expect(isNonEvmTransactionMethod('sendTransfer')).toBe(true);
    expect(isNonEvmTransactionMethod('broadcastPsbt')).toBe(true);
  });

  it('returns false for other methods', () => {
    expect(isNonEvmTransactionMethod('getAccount')).toBe(false);
    expect(isNonEvmTransactionMethod('eth_call')).toBe(false);
  });
});

describe('isNonEvmTransactionErrorEnvelope', () => {
  it('returns true for a result with an error object', () => {
    expect(isNonEvmTransactionErrorEnvelope({ error: { code: -32000 } })).toBe(
      true,
    );
  });

  it('returns false for results without an error object', () => {
    expect(isNonEvmTransactionErrorEnvelope(null)).toBe(false);
    expect(isNonEvmTransactionErrorEnvelope('error')).toBe(false);
    expect(isNonEvmTransactionErrorEnvelope(42)).toBe(false);
    expect(
      isNonEvmTransactionErrorEnvelope([{ error: { code: -32000 } }]),
    ).toBe(false);
    expect(isNonEvmTransactionErrorEnvelope({ error: null })).toBe(false);
    expect(isNonEvmTransactionErrorEnvelope({ error: 'oops' })).toBe(false);
    expect(isNonEvmTransactionErrorEnvelope({ signature: '0x1' })).toBe(false);
  });
});

describe('trackNonEvmDappTransactionFailed', () => {
  it('tracks the event with the classified failure axes', () => {
    const { messenger, call } = createMockedMessenger();

    trackNonEvmDappTransactionFailed(messenger, {
      origin: ORIGIN,
      scope: SCOPE,
      method: 'signAndSendTransaction',
      error: { code: 4001, message: 'User rejected the request.' },
    });

    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('AnalyticsController:trackEvent', {
      name: 'Dapp Transaction Failed',
      properties: {
        anonymous: true,
        failure_phase: 'confirmation',
        error_code: 'user_rejected',
        origin: ORIGIN,
        chain_id_caip: SCOPE,
        method: 'signAndSendTransaction',
      },
      sensitiveProperties: {},
      saveDataRecording: false,
      hasProperties: true,
    });
  });

  it('does not throw when tracking the event fails', () => {
    const { messenger, call } = createMockedMessenger();
    const trackError = new Error('tracking failed');
    call.mockImplementation(() => {
      throw trackError;
    });
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    expect(() =>
      trackNonEvmDappTransactionFailed(messenger, {
        origin: ORIGIN,
        scope: SCOPE,
        method: 'signTransaction',
        error: { code: -32000 },
      }),
    ).not.toThrow();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'Failed to track Dapp Transaction Failed event',
      trackError,
    );
    consoleErrorSpy.mockRestore();
  });
});
