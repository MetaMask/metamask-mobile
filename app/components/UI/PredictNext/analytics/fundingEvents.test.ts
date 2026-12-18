import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictWithdrawReceipt,
} from '../types';
import {
  type PredictDepositBackendCode,
  buildDepositApiStatusProperties,
  buildDepositStepProperties,
  buildWithdrawResultProperties,
  buildWithdrawStepProperties,
  depositOutcomeSteps,
  withdrawPreviewFailureReason,
} from './fundingEvents';

const ADDRESS = '0x1111111111111111111111111111111111111111';
const TX_HASH = `0x${'ab'.repeat(32)}`;
const OPERATION_ID = '6f1c7a52-8f3e-4d8b-9c1e-2a4b5c6d7e8f';
const PREVIEW_ID = '7a2d8b63-9f4e-4e9c-8d2f-3b5c6d7e8f90';

/** Every value an event built from these objects must never carry. */
const IDENTIFIERS = [ADDRESS, TX_HASH, OPERATION_ID, PREVIEW_ID];

const expectNoIdentifiers = (properties: object): void => {
  const text = JSON.stringify(properties).toLowerCase();
  for (const identifier of IDENTIFIERS) {
    expect(text).not.toContain(identifier.toLowerCase());
  }
};

const deposit = (
  overrides: Partial<PredictDepositOperation> = {},
): PredictDepositOperation =>
  ({
    operationId: OPERATION_ID,
    status: 'completed',
    amount: '25.00',
    chainId: 8453,
    tokenContract: BASE_DEPOSIT_NETWORK.usdc.address,
    depositAddress: ADDRESS,
    planExpiresAt: null,
    txHash: TX_HASH,
    createdAt: '2026-12-08T10:00:00.000Z',
    next: { kind: 'review', supportReference: OPERATION_ID },
    ...overrides,
  }) as PredictDepositOperation;

const receipt = (
  overrides: Partial<PredictWithdrawReceipt> = {},
): PredictWithdrawReceipt =>
  ({
    operationId: OPERATION_ID,
    previewId: PREVIEW_ID,
    venueId: 'kalshi',
    currency: 'USD',
    mode: 'fixed',
    status: 'processing',
    needsManualReview: false,
    requestedAmount: '10.00',
    withdrawnAmount: null,
    venueTransferId: 'transfer-1',
    destination: { address: ADDRESS, network: 'base', source: 'venue' },
    createdAt: '2026-12-08T10:00:00.000Z',
    resolvedAt: null,
    ...overrides,
  }) as PredictWithdrawReceipt;

describe('buildDepositStepProperties', () => {
  it('describes the wallet transfer and leaves the amount off initiated', () => {
    expect(
      buildDepositStepProperties(
        { status: 'initiated' },
        {
          sourceSurface: 'home_add_funds',
          environment: {
            network: BASE_SEPOLIA_DEPOSIT_NETWORK,
            transferMode: 'simulated',
          },
          amount: '5.00' as PredictAmount,
        },
      ),
    ).toEqual({
      status: 'initiated',
      source_surface: 'home_add_funds',
      funding_method: 'wallet_transfer',
      deposit_rail: 'base_usdc',
      transfer_mode: 'simulated',
      payment_token_symbol: 'USDC',
      source_chain_id: 84532,
      amount_usd: undefined,
      failure_reason: undefined,
      failure_stage: undefined,
      has_funds_moved: undefined,
    });
  });

  it('sends the amount from submitted onward', () => {
    expect(
      buildDepositStepProperties(
        { status: 'submitted' },
        { amount: '12.50' as PredictAmount },
      ),
    ).toMatchObject({ status: 'submitted', amount_usd: 12.5 });
  });
});

describe('deposit step backend code', () => {
  it('sends the backend refusal code with its failed step', () => {
    expect(
      buildDepositStepProperties(
        {
          status: 'client_failed',
          failure_reason: 'deposit_rejected',
          failure_stage: 'prepare',
          backend_code: 'deposit_address_invalid',
        },
        {},
      ),
    ).toMatchObject({ backend_code: 'deposit_address_invalid' });
  });
});

describe('buildDepositApiStatusProperties', () => {
  it.each([
    'awaiting_transfer',
    'processing',
    'completed',
    'cancelled',
    'failed',
    'under_review',
  ] as const)(
    'sends %s with its amount and nothing that identifies the deposit',
    (status) => {
      const properties = buildDepositApiStatusProperties(deposit({ status }));

      expect(properties).toEqual({
        status,
        amount_usd: 25,
        deposit_rail: 'base_usdc',
      });
      expectNoIdentifiers(properties);
    },
  );
});

describe('depositOutcomeSteps', () => {
  it.each([
    ['user-mismatch', 'plan_mismatch'],
    ['audience-mismatch', 'plan_mismatch'],
    ['no-usable-keys', 'unknown'],
    ['expired', 'plan_expired'],
  ] as const)(
    'records %s as %s without sending the verifier reason',
    (reason, failureReason) => {
      const steps = depositOutcomeSteps({
        kind: 'signature_unverified',
        reason,
      });

      expect(steps).toStrictEqual([
        {
          status: 'client_failed',
          failure_reason: failureReason,
          failure_stage: 'prepare',
        },
      ]);
    },
  );
  it('sends nothing more for a reported transfer, already sent when it went out', () => {
    expect(
      depositOutcomeSteps({
        kind: 'submitted',
        deposit: deposit(),
        reported: true,
      }),
    ).toEqual([]);
  });

  it('marks moved funds when the report was lost', () => {
    expect(
      depositOutcomeSteps({
        kind: 'submitted',
        deposit: deposit(),
        reported: false,
      }),
    ).toEqual([
      {
        status: 'client_failed',
        failure_reason: 'report_failed',
        failure_stage: 'report',
        has_funds_moved: true,
      },
    ]);
  });

  it('tells a rejected wallet confirmation from a failure', () => {
    expect(depositOutcomeSteps({ kind: 'rejected' })).toEqual([
      { status: 'wallet_confirmation_rejected' },
    ]);
  });

  it('sends blocked_by_open_deposit when another deposit is open', () => {
    expect(depositOutcomeSteps({ kind: 'in_progress', deposit: null })).toEqual(
      [{ status: 'blocked_by_open_deposit' }],
    );
  });

  it('leaves a deposit the API already closed to the API status', () => {
    expect(
      depositOutcomeSteps({ kind: 'already_resolved', deposit: deposit() }),
    ).toEqual([]);
  });

  it.each([
    ['expiry', 'plan_expired'],
    ['amount', 'plan_mismatch'],
    ['no_plan', 'plan_mismatch'],
  ] as const)('maps a %s plan mismatch to %s', (reason, failureReason) => {
    expect(depositOutcomeSteps({ kind: 'plan_mismatch', reason })).toEqual([
      {
        status: 'client_failed',
        failure_reason: failureReason,
        failure_stage: 'prepare',
      },
    ]);
  });

  it.each([
    [PredictErrorCode.DEPOSIT_AMOUNT_REJECTED, 'prepare', 'amount_rejected'],
    [PredictErrorCode.DEPOSIT_FAILED, 'prepare', 'deposit_rejected'],
    [PredictErrorCode.DEPOSIT_FAILED, 'transfer', 'unknown'],
    [PredictErrorCode.DEPOSIT_MISMATCH, 'prepare', 'request_mismatch'],
    [PredictErrorCode.VENUE_SIGNING_REFUSED, 'prepare', 'signing_refused'],
    [PredictErrorCode.RATE_LIMITED, 'prepare', 'rate_limited'],
    [PredictErrorCode.NETWORK_ERROR, 'prepare', 'network_error'],
    [PredictErrorCode.VENUE_UNAVAILABLE, 'prepare', 'venue_unavailable'],
    [
      PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH,
      'transfer',
      'transfer_mismatch',
    ],
    [PredictErrorCode.INVALID_RESPONSE, 'prepare', 'unknown'],
  ] as const)('maps %s at %s to %s', (code, stage, failureReason) => {
    expect(
      depositOutcomeSteps({
        kind: 'failed',
        stage,
        error: PredictError.from(code),
      }),
    ).toEqual([
      {
        status: 'client_failed',
        failure_reason: failureReason,
        failure_stage: stage,
      },
    ]);
  });

  it.each([
    'deposit_rejected',
    'deposit_address_invalid',
    'address_request_lost',
  ] satisfies PredictDepositBackendCode[])(
    'sends the API refusal code %s on a failed prepare step',
    (backendCode) => {
      expect(
        depositOutcomeSteps({
          kind: 'failed',
          stage: 'prepare',
          error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED, {
            metadata: { bodyCode: backendCode },
          }),
        }),
      ).toEqual([
        {
          status: 'client_failed',
          failure_reason: 'deposit_rejected',
          failure_stage: 'prepare',
          backend_code: backendCode,
        },
      ]);
    },
  );

  it('leaves out a refusal code this build does not send', () => {
    expect(
      depositOutcomeSteps({
        kind: 'failed',
        stage: 'prepare',
        error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED, {
          metadata: { bodyCode: 'unrecognized_refusal' },
        }),
      }),
    ).toStrictEqual([
      {
        status: 'client_failed',
        failure_reason: 'deposit_rejected',
        failure_stage: 'prepare',
      },
    ]);
  });

  it('marks moved funds when the API refused the report', () => {
    expect(
      depositOutcomeSteps({
        kind: 'failed',
        stage: 'report',
        error: PredictError.from(PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH),
      }),
    ).toEqual([
      {
        status: 'client_failed',
        failure_reason: 'transfer_mismatch',
        failure_stage: 'report',
        has_funds_moved: true,
      },
    ]);
  });
});

describe('withdraw properties', () => {
  it('sends the requested amount and network, never the destination', () => {
    const properties = buildWithdrawStepProperties('preview_viewed', {
      amount: '10.00',
      preview: {
        destination: { address: ADDRESS, network: 'base', source: 'venue' },
      },
    });

    expect(properties).toEqual({
      status: 'preview_viewed',
      amount_usd: 10,
      withdraw_mode: 'fixed',
      destination_network: 'base',
      failure_reason: undefined,
    });
    expectNoIdentifiers(properties);
  });

  it('leaves out an amount that is not a number yet', () => {
    expect(buildWithdrawStepProperties('initiated', { amount: '' })).toEqual(
      expect.objectContaining({ amount_usd: undefined }),
    );
  });

  it.each(['pending', 'processing', 'failed', 'returned'] as const)(
    'sends a %s receipt with manual review and no identifier',
    (status) => {
      const properties = buildWithdrawResultProperties(
        receipt({ status, needsManualReview: true }),
      );

      expect(properties).toEqual({
        status,
        amount_usd: 10,
        withdraw_mode: 'fixed',
        destination_network: 'base',
        needs_manual_review: true,
        failure_reason: undefined,
      });
      expectNoIdentifiers(properties ?? {});
    },
  );

  it('sends the rejection code on rejected', () => {
    expect(
      buildWithdrawResultProperties(
        receipt({
          status: 'rejected',
          rejectionCode: 'step_up_verification_required',
        }),
      ),
    ).toMatchObject({
      status: 'rejected',
      failure_reason: 'step_up_verification_required',
    });
  });

  it('maps an unknown rejection code to venue_rejected, never passing it through', () => {
    expect(
      buildWithdrawResultProperties(
        receipt({
          status: 'rejected',
          rejectionCode: 'kalshi_internal_code_42' as never,
        }),
      ),
    ).toMatchObject({ status: 'rejected', failure_reason: 'venue_rejected' });
  });

  it('does not send settled, which no withdrawal reaches yet', () => {
    expect(
      buildWithdrawResultProperties(
        receipt({
          status: 'settled',
          withdrawnAmount: '10.00' as PredictAmount,
        }),
      ),
    ).toBeUndefined();
  });

  it.each([
    [PredictErrorCode.PREVIEW_EXPIRED, 'preview_expired'],
    [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED, 'account_not_enabled'],
    [PredictErrorCode.VENUE_UNAVAILABLE, 'venue_unavailable'],
    [PredictErrorCode.RATE_LIMITED, 'rate_limited'],
    [PredictErrorCode.AMOUNT_BELOW_MINIMUM, 'unknown'],
  ] as const)('maps a %s preview failure to %s', (code, reason) => {
    expect(withdrawPreviewFailureReason(PredictError.from(code))).toBe(reason);
  });
});
