import { createNextState } from '@reduxjs/toolkit';
import { SolScope } from '@metamask/keyring-api';
import type { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';
import { HandlerType } from '@metamask/snaps-utils';
import { create } from '@metamask/superstruct';
import { createDeferredPromise } from '@metamask/utils';

import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import { SOLANA_WALLET_SNAP_ID } from '../../../../../core/SnapKeyring/SolanaWalletSnap';
import Logger from '../../../../../util/Logger';
import {
  PACK_PARTNER_TIMINGS,
  MAX_MULTIPACK_COUNT,
} from './constants/packPartner';
import { type PackPartnerEnvironment } from './constants/environment';
import { PpNftWonStruct } from './schemas/packPartner';
import { wireWithMemo } from './services/solanaTransaction.fixtures';
import { nftWon } from './services/api.fixtures';
import type {
  PackPartnerApi,
  OpenPackResult,
  PackStatus,
} from '../../services/clients/PackPartnerApiClient';
import { createPackPartnerError } from './services/errors';
import type {
  PackPartnerBuybackOperation,
  PackPartnerErrorCode,
  PackPartnerNftStandard,
  PackPartnerPackRef,
  PackPartnerPackOperation,
  PackPartnerAccount,
} from './types/packPartner';
import {
  PackPartnerProvider,
  type PackPartnerProviderOptions,
} from './PackPartnerProvider';
import { getDefaultPackPartnerState, type PackPartnerState } from './state';

type HandleRequest = SnapControllerHandleRequestAction['handler'];
type QueryFamily = readonly [string, ...string[]];

const { OPEN_POLL_ATTEMPTS, OPEN_POLL_INTERVAL, OPEN_WINDOW } =
  PACK_PARTNER_TIMINGS;

const NOW = Date.parse('2026-09-29T12:00:00.000Z');
const MINUTE = 60_000;

const ACCOUNT: PackPartnerAccount = {
  id: '3f1c2b7e-8a4d-4c1e-9f0a-2b6d5e7c8a91',
  address: '78ieXfmDY4ZG2t6PzY183YjpmpJkmzThgZHV6ZVxyare',
};
const OTHER_ACCOUNT: PackPartnerAccount = {
  id: '7d2e9a41-5b3c-4f6e-8a1d-0c9b8e7f6a52',
  address: '7cjEct8b9jCAyQaCTefikqXkh9iU3j8BaUVdX7pWf3Lc',
};

const PACK: PackPartnerPackRef = {
  code: 'pokemon_25',
  name: 'Pokemon 25',
  price: 25,
  priceAmount: '25000000',
};
const MEMO = 'cc-7582548c-cf8c-42cb-b18f-1a8d76749c8a';
const SECOND_MEMO = 'cc-2b6f0a4e-91d3-4c7a-8e5f-3d1c9b7a6e42';
const BATCH_ID = 'yolo-4f2a9c1e';
const SALE_MEMO = 'cc-11111111-2222-4333-8444-555555555555';
const PURCHASE_SIGNATURE = 'purchase-signature';
const SALE_SIGNATURE = 'sale-signature';
const CARD_MINT = 'H4DUb7Y2RdDJjkeqSfwNGSQrPRRZeUnkidRKUMBNAfW1';
const OTHER_MINT = '9iQWVTEBXJmw7N5ZoPE1njuijtfAcXsDhUzwDY88ZBoh';
const SALE_AMOUNT = '19550000';
const OFFER_AMOUNT = '42500000';

const NFT_WON = create(nftWon, PpNftWonStruct);

const PURCHASE_TX = wireWithMemo(MEMO);
const SALE_TX = wireWithMemo(SALE_MEMO);
const SIGNED_PURCHASE_TX = 'c2lnbmVkLXB1cmNoYXNlLXRyYW5zYWN0aW9u';
const SIGNED_SALE_TX = 'c2lnbmVkLXNhbGUtdHJhbnNhY3Rpb24=';

/** Families `PackPartnerDataService` reads are refreshed through. */
const OWNED_CARDS_FAMILY = [
  'PackPartnerDataService:getOwnedCards',
  'mainnet',
  ACCOUNT.address,
];
const OFFER_FAMILY = [
  'PackPartnerDataService:getBuybackOffer',
  'mainnet',
  CARD_MINT,
];

const createApi = (): jest.Mocked<PackPartnerApi> => ({
  getInventory: jest.fn(),
  getRecentOpenings: jest.fn(),
  getMachines: jest.fn(),
  getStatus: jest.fn(),
  generatePack: jest.fn(),
  generatePacks: jest.fn(),
  submitTransaction: jest.fn(),
  openPack: jest.fn(),
  getPackStatus: jest.fn().mockResolvedValue(undefined),
  getBuybackAvailability: jest.fn(),
  createBuyback: jest.fn(),
  checkBuyback: jest.fn(),
  getWalletCards: jest.fn(),
});

/**
 * Copy without the `undefined` fields, so overrides can remove a field.
 *
 * @param value - Record to compact.
 * @returns The compacted record.
 */
const compact = <Value extends object>(value: Value): Value =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Value;

const buildOperation = (
  overrides: Partial<PackPartnerPackOperation> = {},
): PackPartnerPackOperation =>
  compact({
    memo: MEMO,
    packCode: PACK.code,
    packName: PACK.name,
    price: PACK.price,
    priceAmount: PACK.priceAmount,
    status: 'generated',
    createdAt: NOW,
    updatedAt: NOW,
    transaction: wireWithMemo(overrides.memo ?? MEMO),
    ...overrides,
  });

/** Purchase signed and handed to PackPartner: only its memo remains. */
const submittedOperation = (
  overrides: Partial<PackPartnerPackOperation> = {},
): PackPartnerPackOperation =>
  buildOperation({ status: 'submitted', transaction: undefined, ...overrides });

const buildSale = (
  overrides: Partial<PackPartnerBuybackOperation> = {},
): PackPartnerBuybackOperation =>
  compact({
    mint: CARD_MINT,
    memo: SALE_MEMO,
    status: 'pending',
    amount: SALE_AMOUNT,
    submissionAttempted: true,
    signature: SALE_SIGNATURE,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  });

const awarded = (mint = CARD_MINT): OpenPackResult => ({
  status: 'awarded',
  mint,
  transactionSignature: 'send-signature',
  nft: NFT_WON,
  rarity: 'rare',
  buybackAmount: OFFER_AMOUNT,
});

const pending = (
  code: 'WAITING_FOR_WEBHOOK' | 'SEND_PENDING' = 'WAITING_FOR_WEBHOOK',
): OpenPackResult => ({ status: 'pending', code });

const packStatus = (overrides: Partial<PackStatus> = {}): PackStatus => ({
  memo: MEMO,
  isPaid: false,
  isDelivered: false,
  isRefunded: false,
  createdAt: NOW,
  ...overrides,
});

const apiError = (
  code: PackPartnerErrorCode,
  status?: number,
): ReturnType<typeof createPackPartnerError> =>
  createPackPartnerError({ code, status });

/**
 * `/submitTransaction` 4xx, as the API client maps it: a rate limit stays
 * retryable at the HTTP level although nothing was sent.
 *
 * @param code - Mapped code.
 * @param status - HTTP status.
 * @returns The refusal.
 */
const submissionRefusal = (
  code: 'SUBMIT_FAILED' | 'RATE_LIMITED',
  status: number,
): ReturnType<typeof createPackPartnerError> =>
  createPackPartnerError({
    code,
    status,
    retryable: code === 'RATE_LIMITED',
    context: 'POST /submitTransaction',
  });

/**
 * Journal of one account.
 *
 * @param params - Content.
 * @param params.operations - Purchases of the account.
 * @param params.sales - Buybacks of the account.
 * @param params.address - Account address.
 * @returns The provider state.
 */
const stateFor = ({
  operations = [],
  sales = [],
  address = ACCOUNT.address,
}: {
  operations?: PackPartnerPackOperation[];
  sales?: PackPartnerBuybackOperation[];
  address?: string;
}): PackPartnerState => ({
  operations: operations.length
    ? {
        [address]: Object.fromEntries(
          operations.map((operation) => [operation.memo, operation]),
        ),
      }
    : {},
  sales: sales.length
    ? { [address]: Object.fromEntries(sales.map((sale) => [sale.mint, sale])) }
    : {},
});

const setup = ({
  state,
  environment = 'mainnet',
}: {
  state?: Partial<PackPartnerState>;
  environment?: PackPartnerEnvironment;
} = {}): Setup => {
  let currentState: PackPartnerState = {
    ...getDefaultPackPartnerState(),
    ...state,
  };
  // Every state written through `updateState`, in order.
  const snapshots: PackPartnerState[] = [];
  const listeners: ((state: PackPartnerState) => void)[] = [];
  const subscribe = (listener: (state: PackPartnerState) => void): void => {
    listeners.push(listener);
  };
  const handleRequest = jest.fn<
    ReturnType<HandleRequest>,
    Parameters<HandleRequest>
  >();
  const api = createApi();
  const invalidateQueries = jest
    .fn<Promise<void>, [QueryFamily]>()
    .mockResolvedValue(undefined);
  const clock = { now: NOW };
  const sleep = jest.fn<Promise<void>, [number]>().mockResolvedValue(undefined);
  const checkpoint = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  const readSignature = jest.fn().mockResolvedValue('unknown');
  const readBlockhashValidity = jest.fn().mockResolvedValue(true);
  const getBlockhashForMemo = jest
    .fn()
    .mockReturnValue('11111111111111111111111111111111');
  const provider = new PackPartnerProvider(api, {
    getBlockhashForMemo,
    checkpoint,
    readSignature,
    readBlockhashValidity,
    getState: (): PackPartnerState => currentState,
    updateState: (recipe): void => {
      currentState = createNextState(currentState, recipe);
      snapshots.push(currentState);
      listeners.forEach((listener) => listener(currentState));
    },
    requestSnap: handleRequest,
    invalidateQueries,
    environment,
    now: (): number => clock.now,
    sleep,
  });
  return {
    provider,
    getBlockhashForMemo,
    checkpoint,
    readSignature,
    readBlockhashValidity,
    subscribe,
    snapshots,
    handleRequest,
    api,
    invalidateQueries,
    clock,
    sleep,
  };
};

interface Setup {
  provider: PackPartnerProvider;
  api: ReturnType<typeof createApi>;
  handleRequest: jest.MockedFunction<HandleRequest>;
  checkpoint: jest.MockedFunction<PackPartnerProviderOptions['checkpoint']>;
  getBlockhashForMemo: jest.MockedFunction<
    PackPartnerProviderOptions['getBlockhashForMemo']
  >;
  readSignature: jest.MockedFunction<
    NonNullable<PackPartnerProviderOptions['readSignature']>
  >;
  readBlockhashValidity: jest.MockedFunction<
    NonNullable<PackPartnerProviderOptions['readBlockhashValidity']>
  >;
  subscribe: (listener: (state: PackPartnerState) => void) => void;
  snapshots: PackPartnerState[];
  invalidateQueries: jest.Mock<Promise<void>, [QueryFamily]>;
  clock: { now: number };
  sleep: jest.Mock<Promise<void>, [number]>;
}

/** Snap signs the purchase, PackPartner confirms it and awards the card. */
const mockHappyPurchase = ({ api, handleRequest }: Setup): void => {
  handleRequest.mockResolvedValue({
    signedTransaction: SIGNED_PURCHASE_TX,
    signature: PURCHASE_SIGNATURE,
  });
  api.submitTransaction.mockResolvedValue({
    signature: PURCHASE_SIGNATURE,
    confirmationStatus: 'confirmed',
  });
  api.openPack.mockResolvedValue(awarded());
};

/** PackPartner builds the real buyback, Snap signs, submission succeeds. */
const mockHappySale = ({ api, handleRequest }: Setup): void => {
  api.getBuybackAvailability.mockResolvedValue({
    available: true,
    amount: SALE_AMOUNT,
  });
  api.createBuyback.mockResolvedValue({
    transaction: SALE_TX,
    amount: SALE_AMOUNT,
    memo: SALE_MEMO,
  });
  handleRequest.mockResolvedValue({
    signedTransaction: SIGNED_SALE_TX,
    signature: SALE_SIGNATURE,
  });
  api.submitTransaction.mockResolvedValue({
    signature: SALE_SIGNATURE,
    confirmationStatus: 'confirmed',
  });
};

const getOperation = (
  provider: PackPartnerProvider,
  memo = MEMO,
  address = ACCOUNT.address,
): PackPartnerPackOperation | undefined =>
  provider.state.operations[address]?.[memo];

const getSale = (
  provider: PackPartnerProvider,
  mint = CARD_MINT,
  address = ACCOUNT.address,
): PackPartnerBuybackOperation | undefined =>
  provider.state.sales[address]?.[mint];

/** Every state the provider wrote, serialized for content checks. */
const writtenStates = ({ snapshots }: Setup): string =>
  JSON.stringify(snapshots);

/** Records each distinct status the operation goes through. */
const recordStatuses = (
  subscribe: Setup['subscribe'],
  memo = MEMO,
): string[] => {
  const statuses: string[] = [];
  subscribe((state) => {
    const current = state.operations[ACCOUNT.address]?.[memo]?.status;
    if (current && statuses[statuses.length - 1] !== current) {
      statuses.push(current);
    }
  });
  return statuses;
};

const REFRESH_FAILURE_MESSAGE =
  'Collectibles: failed to refresh PackPartner reads after an operation';

/** Ways `invalidateQueries` can fail: neither may fail the outcome. */
const refreshFailures: [
  string,
  (invalidate: Setup['invalidateQueries']) => void,
][] = [
  [
    'rejects',
    (invalidate) => {
      invalidate.mockRejectedValue(new Error('cache down'));
    },
  ],
  [
    'throws synchronously',
    (invalidate) => {
      invalidate.mockImplementation(() => {
        throw new Error('cache down');
      });
    },
  ],
];

/** Buyback context the Snap validates before signing. */
const buybackSnapContext = (
  expectedStandard: PackPartnerNftStandard,
  mint = CARD_MINT,
): ReturnType<typeof expect.objectContaining> =>
  expect.objectContaining({
    request: expect.objectContaining({
      method: 'signPackPartnerBuyback',
      params: expect.objectContaining({
        context: {
          amount: SALE_AMOUNT,
          assetAddress: mint,
          expectedStandard,
        },
      }),
    }),
  });

describe('PackPartnerProvider', () => {
  let loggerErrorSpy: jest.SpyInstance;
  let devLogSpy: jest.SpyInstance;

  beforeEach(() => {
    loggerErrorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    devLogSpy = jest
      .spyOn(DevLogger, 'log')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const purchase = { account: ACCOUNT, memo: MEMO };
  const setupPurchases = (...operations: PackPartnerPackOperation[]): Setup =>
    setup({ state: stateFor({ operations }) });

  const setupHappyPurchase = (
    operation = buildOperation(),
    environment: PackPartnerEnvironment = 'mainnet',
  ): Setup => {
    const context = setup({
      state: stateFor({ operations: [operation] }),
      environment,
    });
    mockHappyPurchase(context);
    return context;
  };

  describe('constructor', () => {
    it('starts from the default state', () => {
      const { provider } = setup();

      expect(provider.state).toStrictEqual(getDefaultPackPartnerState());
    });

    it('keeps the given journal', () => {
      const state = stateFor({
        operations: [submittedOperation()],
        sales: [buildSale()],
      });

      const { provider } = setup({ state });

      expect(provider.state).toStrictEqual(state);
    });
  });

  describe('generatePack', () => {
    it('stores a generated operation and returns its memo', async () => {
      const { provider, api } = setup();
      api.generatePack.mockResolvedValue({
        memo: MEMO,
        transaction: PURCHASE_TX,
      });

      const memo = await provider.generatePack({
        account: ACCOUNT,
        pack: PACK,
      });

      expect(memo).toBe(MEMO);
      expect(api.generatePack).toHaveBeenCalledWith({
        playerAddress: ACCOUNT.address,
        packType: PACK.code,
      });
      expect(getOperation(provider)).toStrictEqual(buildOperation());
    });

    it('stores every pack of a reviewed batch under its batch id', async () => {
      const { provider, api } = setup();
      api.generatePacks.mockResolvedValue({
        yoloId: BATCH_ID,
        transactions: [
          { memo: MEMO, transaction: PURCHASE_TX },
          { memo: SECOND_MEMO, transaction: wireWithMemo(SECOND_MEMO) },
        ],
      });

      const memo = await provider.generatePack({
        account: ACCOUNT,
        pack: PACK,
        options: { quantity: 2, turbo: true },
      });

      expect(memo).toBe(MEMO);
      expect(api.generatePacks).toHaveBeenCalledWith({
        playerAddress: ACCOUNT.address,
        packType: PACK.code,
        count: 2,
        turbo: true,
      });
      expect(getOperation(provider, SECOND_MEMO)).toStrictEqual(
        buildOperation({
          memo: SECOND_MEMO,
          batchMemos: [MEMO, SECOND_MEMO],
          batchId: BATCH_ID,
          turbo: true,
        }),
      );
    });

    it.each([0, 1.5, MAX_MULTIPACK_COUNT + 1])(
      'rejects a quantity of %s without calling PackPartner',
      async (quantity) => {
        const { provider, api } = setup();

        await expect(
          provider.generatePack({
            account: ACCOUNT,
            pack: PACK,
            options: { quantity, turbo: false },
          }),
        ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

        expect(api.generatePack).not.toHaveBeenCalled();
        expect(api.generatePacks).not.toHaveBeenCalled();
      },
    );

    it('stores the reviewed base-unit price as the amount to sign', async () => {
      const { provider, api } = setup();
      api.generatePack.mockResolvedValue({
        memo: MEMO,
        transaction: PURCHASE_TX,
      });

      await provider.generatePack({
        account: ACCOUNT,
        pack: { ...PACK, price: 12.5, priceAmount: '12500000' },
      });

      expect(getOperation(provider)).toMatchObject({
        price: 12.5,
        priceAmount: '12500000',
      });
    });

    // Pack data cached by an earlier build carries no base-unit price.
    const { priceAmount: _priceAmount, ...packWithoutAmount } = PACK;

    it.each<[string, PackPartnerPackRef]>([
      ['a missing', packWithoutAmount as PackPartnerPackRef],
      ['an empty', { ...PACK, priceAmount: '' }],
      ['a zero', { ...PACK, priceAmount: '0' }],
      ['a decimal', { ...PACK, priceAmount: '25000000.5' }],
      ['a negative', { ...PACK, priceAmount: '-25000000' }],
      ['an exponent', { ...PACK, priceAmount: '25e6' }],
    ])(
      'rejects %s priceAmount without calling PackPartner',
      async (_label, pack) => {
        const { provider, api } = setup();

        await expect(
          provider.generatePack({ account: ACCOUNT, pack }),
        ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
        await expect(
          provider.generatePack({
            account: ACCOUNT,
            pack,
            options: { quantity: 2, turbo: false },
          }),
        ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

        expect(api.generatePack).not.toHaveBeenCalled();
        expect(api.generatePacks).not.toHaveBeenCalled();
        expect(provider.state.operations).toStrictEqual({});
      },
    );

    it('stores nothing when PackPartner refuses', async () => {
      const { provider, api } = setup();
      api.generatePack.mockRejectedValue(apiError('MACHINE_UNAVAILABLE', 500));

      await expect(
        provider.generatePack({ account: ACCOUNT, pack: PACK }),
      ).rejects.toMatchObject({ code: 'MACHINE_UNAVAILABLE' });
      expect(provider.state.operations).toStrictEqual({});
    });
  });

  describe('durable submission', () => {
    it.each(['purchase', 'multipack', 'buyback'] as const)(
      'waits for storage and stops a %s when writing fails',
      async (kind) => {
        const entered = createDeferredPromise<void>();
        const disk = createDeferredPromise<void>();
        const memos = [MEMO, 'second-memo'];
        const operations =
          kind === 'multipack'
            ? memos.map((memo) => buildOperation({ memo, batchMemos: memos }))
            : [buildOperation()];
        const context = setupPurchases(...operations);
        mockHappyPurchase(context);
        if (kind === 'buyback') mockHappySale(context);
        context.checkpoint.mockImplementation(async () => {
          if (
            context.checkpoint.mock.calls.length ===
            (kind === 'multipack' ? 2 : 1)
          )
            entered.resolve();
          return disk.promise;
        });

        const action =
          kind === 'buyback'
            ? context.provider.sellCard({
                account: ACCOUNT,
                mint: CARD_MINT,
                expectedAmount: SALE_AMOUNT,
              })
            : kind === 'multipack'
              ? context.provider.completePacks(purchase)
              : context.provider.completePack(purchase);
        await entered.promise;
        expect(context.checkpoint).toHaveBeenCalledTimes(
          kind === 'multipack' ? 2 : 1,
        );
        expect(context.api.submitTransaction).not.toHaveBeenCalled();
        disk.reject(new Error('disk full'));

        await expect(action).rejects.toBeDefined();
        expect(context.api.submitTransaction).not.toHaveBeenCalled();
      },
    );

    it('recovers a legacy memo using the signature returned by pack status and keeps a paid pack without a deadline', async () => {
      const { clock, api, readSignature, provider, handleRequest } = setup({
        environment: 'devnet',
        state: stateFor({ operations: [submittedOperation()] }),
      });
      clock.now = NOW + 365 * 24 * 60 * 60 * 1000;
      api.getPackStatus.mockResolvedValue(
        packStatus({ paymentSignature: PURCHASE_SIGNATURE }),
      );
      readSignature.mockResolvedValue('confirmed');
      await provider.recoverOperations({ address: ACCOUNT.address });

      expect(readSignature).toHaveBeenCalledWith('devnet', PURCHASE_SIGNATURE);
      expect(getOperation(provider)).toMatchObject({
        status: 'paid',
        memo: MEMO,
        signature: PURCHASE_SIGNATURE,
      });
      expect(api.submitTransaction).not.toHaveBeenCalled();
      expect(handleRequest).not.toHaveBeenCalled();
    });

    it.each([
      [
        'refunded',
        { isRefunded: true, isDelivered: true, mint: CARD_MINT },
        'failed',
      ],
      [
        'turbo payout',
        {
          isDelivered: true,
          mint: CARD_MINT,
          automaticSale: true,
          buybackAmount: SALE_AMOUNT,
        },
        'opened',
      ],
      [
        'turbo payout without a mint',
        { automaticSale: true, buybackAmount: SALE_AMOUNT },
        'opened',
      ],
    ] as const)(
      'settles a %s without recording a mint link',
      async (_label, status, expected) => {
        const { api, provider } = setupPurchases(
          submittedOperation({ status: 'paid', turbo: true }),
        );
        api.getPackStatus.mockResolvedValue(packStatus(status));
        await provider.recoverOperations({ address: ACCOUNT.address });
        expect(getOperation(provider)?.status).toBe(expected);
        expect(provider.state.openingMemos).toBeUndefined();
        expect(api.submitTransaction).not.toHaveBeenCalled();
      },
    );

    it('preserves the paid pack when the partner reports a zero Turbo payout', async () => {
      const { api, provider } = setupPurchases(
        submittedOperation({ status: 'paid', turbo: true }),
      );
      api.getPackStatus.mockResolvedValue(
        packStatus({
          isDelivered: true,
          automaticSale: true,
          buybackAmount: '0',
          mint: CARD_MINT,
        }),
      );

      await provider.recoverOperations({ address: ACCOUNT.address });

      expect(getOperation(provider)?.status).toBe('paid');
      expect(provider.state.openingMemos).toBeUndefined();
    });

    it('keeps delivery pending if the mint link cannot be saved', async () => {
      const { api, checkpoint, provider } = setupPurchases(
        submittedOperation({ status: 'paid' }),
      );
      api.openPack.mockResolvedValue(awarded());
      checkpoint.mockRejectedValue(new Error('disk full'));
      await expect(provider.completePack(purchase)).rejects.toBeDefined();
      provider.dismissOperation(purchase);
      expect(getOperation(provider)?.status).toBe('paid');
    });
  });

  describe('completePack', () => {
    describe('happy path', () => {
      it.each([PACK.priceAmount, '24990000'])(
        'signs the reviewed base-unit amount %s and opens the pack after the webhook',
        async (priceAmount) => {
          // The displayed price stays the same even when the reviewed amount differs.
          const { provider, api, handleRequest, sleep, subscribe } =
            setupHappyPurchase(buildOperation({ priceAmount }));
          api.openPack
            .mockResolvedValueOnce(pending())
            .mockResolvedValueOnce(pending())
            .mockResolvedValueOnce(awarded());
          const statuses = recordStatuses(subscribe);

          const card = await provider.completePack(purchase);

          expect(handleRequest).toHaveBeenCalledTimes(1);
          expect(handleRequest).toHaveBeenCalledWith({
            origin: 'metamask',
            snapId: SOLANA_WALLET_SNAP_ID,
            handler: HandlerType.OnClientRequest,
            request: {
              jsonrpc: '2.0',
              id: expect.any(String),
              method: 'signPackPartnerBuy',
              params: {
                accountId: ACCOUNT.id,
                transaction: PURCHASE_TX,
                scope: SolScope.Mainnet,
                context: { amount: priceAmount },
              },
            },
          });
          expect(api.submitTransaction).toHaveBeenCalledWith({
            signedTransaction: SIGNED_PURCHASE_TX,
          });
          expect(api.openPack).toHaveBeenCalledTimes(3);
          expect(sleep).toHaveBeenCalledTimes(2);
          expect(sleep).toHaveBeenCalledWith(OPEN_POLL_INTERVAL);
          expect(statuses).toStrictEqual(['submitted', 'paid', 'opened']);
          expect(card).toMatchObject({
            mint: CARD_MINT,
            memo: MEMO,
            packCode: PACK.code,
            rarity: 'rare',
            acquiredAt: NOW,
            buyback: { status: 'available', amount: OFFER_AMOUNT },
          });
        },
      );

      it('stores the opened operation with its card as result and no transaction', async () => {
        const { provider } = setupHappyPurchase();

        const card = await provider.completePack(purchase);

        expect(getOperation(provider)).toStrictEqual(
          submittedOperation({
            signature: PURCHASE_SIGNATURE,
            status: 'opened',
            mint: CARD_MINT,
            result: card,
          }),
        );
      });

      it.each(['mainnet', 'devnet'] as const)(
        'refreshes only the owned-card read for the %s account',
        async (environment) => {
          const { provider, api, invalidateQueries } = setupHappyPurchase(
            buildOperation(),
            environment,
          );

          await provider.completePack(purchase);

          expect(invalidateQueries).toHaveBeenCalledTimes(1);
          expect(invalidateQueries).toHaveBeenCalledWith([
            'PackPartnerDataService:getOwnedCards',
            environment,
            ACCOUNT.address,
          ]);
          expect(api.getBuybackAvailability).not.toHaveBeenCalled();
        },
      );

      it.each(refreshFailures)(
        'resolves with the card and logs when the read refresh %s',
        async (_label, failRefresh) => {
          const { invalidateQueries, provider } = setupHappyPurchase();
          const logged = createDeferredPromise<void>();
          loggerErrorSpy.mockImplementation(() => logged.resolve());
          failRefresh(invalidateQueries);

          const card = await provider.completePack(purchase);
          await logged.promise;

          expect(card?.mint).toBe(CARD_MINT);
          expect(getOperation(provider)?.status).toBe('opened');
          expect(loggerErrorSpy).toHaveBeenCalledWith(
            expect.any(Error),
            REFRESH_FAILURE_MESSAGE,
          );
        },
      );

      it('records the purchase submitted, without any transaction, before calling submitTransaction', async () => {
        const { api, provider } = setupHappyPurchase();
        let atSubmission: PackPartnerPackOperation | undefined;
        api.submitTransaction.mockImplementation(async () => {
          atSubmission = getOperation(provider);
          return {
            signature: PURCHASE_SIGNATURE,
            confirmationStatus: 'confirmed',
          };
        });

        await provider.completePack(purchase);

        expect(atSubmission).toStrictEqual(
          submittedOperation({ signature: PURCHASE_SIGNATURE }),
        );
      });

      it('never writes the signed purchase to state', async () => {
        const context = setupHappyPurchase();

        await context.provider.completePack(purchase);

        expect(context.snapshots.length).toBeGreaterThan(0);
        expect(writtenStates(context)).not.toContain(SIGNED_PURCHASE_TX);
        expect(writtenStates(context)).not.toContain('signedTransaction');
      });

      it('keeps the purchase submitted when PackPartner only submitted the payment', async () => {
        const { api, subscribe, provider } = setupHappyPurchase();
        api.submitTransaction.mockResolvedValue({
          signature: PURCHASE_SIGNATURE,
          confirmationStatus: 'submitted',
        });
        const statuses = recordStatuses(subscribe);

        await provider.completePack(purchase);

        expect(statuses).toStrictEqual(['submitted', 'opened']);
      });

      it('shares concurrent calls for the same memo', async () => {
        const { provider, handleRequest, api } = setupHappyPurchase();

        const [first, second] = await Promise.all([
          provider.completePack(purchase),
          provider.completePack(purchase),
        ]);

        expect(first).toBe(second);
        expect(handleRequest).toHaveBeenCalledTimes(1);
        expect(api.submitTransaction).toHaveBeenCalledTimes(1);
        expect(api.openPack).toHaveBeenCalledTimes(1);
      });
    });

    describe('generated', () => {
      it('expires a generated pack with an invalid blockhash without signing it', async () => {
        const { readBlockhashValidity, provider, handleRequest } =
          setupPurchases(buildOperation());
        readBlockhashValidity.mockResolvedValue(false);

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'PACK_EXPIRED',
        });

        expect(handleRequest).not.toHaveBeenCalled();
        expect(getOperation(provider)).toMatchObject({
          status: 'expired',
          error: { code: 'PACK_EXPIRED' },
        });
        expect(getOperation(provider)?.transaction).toBeUndefined();
      });

      it('stops before signing when the injected transaction validator rejects the purchase memo', async () => {
        const operation = buildOperation({
          transaction: wireWithMemo(SECOND_MEMO),
        });
        const { getBlockhashForMemo, provider, handleRequest, api } =
          setupPurchases(operation);

        getBlockhashForMemo.mockImplementation(() => {
          throw createPackPartnerError({ code: 'INVALID_RESPONSE' });
        });

        const run = provider.completePack(purchase);

        await expect(run).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
        expect(getBlockhashForMemo).toHaveBeenCalledWith(
          operation.transaction,
          MEMO,
        );
        expect(handleRequest).not.toHaveBeenCalled();
        expect(api.submitTransaction).not.toHaveBeenCalled();
      });

      it('signs a still-valid blockhash after the former local timeout', async () => {
        const { clock, provider, readBlockhashValidity, handleRequest } =
          setupHappyPurchase();
        clock.now = NOW + 2 * MINUTE;

        await provider.completePack(purchase);

        expect(readBlockhashValidity).toHaveBeenCalledWith(
          'mainnet',
          '11111111111111111111111111111111',
        );
        expect(handleRequest).toHaveBeenCalledTimes(1);
      });

      it('keeps an unsigned pack available if blockhash validity is unknown', async () => {
        const { readBlockhashValidity, provider, handleRequest } =
          setupPurchases(buildOperation());
        readBlockhashValidity.mockResolvedValue(undefined);

        const run = provider.completePack(purchase);

        await expect(run).rejects.toMatchObject({
          code: 'NETWORK_ERROR',
          retryable: true,
        });
        expect(getOperation(provider)?.status).toBe('generated');
        expect(handleRequest).not.toHaveBeenCalled();
      });

      it('keeps the pack generated when signing fails, then signs it on retry', async () => {
        const { handleRequest, provider, api } = setupHappyPurchase();
        handleRequest.mockRejectedValueOnce(new Error('Snap crashed'));

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'SIGNING_REJECTED',
        });
        expect(getOperation(provider)).toMatchObject({
          status: 'generated',
          transaction: PURCHASE_TX,
          error: { code: 'SIGNING_REJECTED' },
        });
        expect(api.submitTransaction).not.toHaveBeenCalled();

        await provider.completePack(purchase);

        expect(handleRequest).toHaveBeenCalledTimes(2);
        expect(getOperation(provider)?.status).toBe('opened');
      });

      it('reports a snap without the guarded buy method', async () => {
        const { handleRequest, provider } = setupPurchases(buildOperation());
        handleRequest.mockRejectedValue(
          Object.assign(new Error('The method does not exist'), {
            code: -32601,
          }),
        );

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'SNAP_UNSUPPORTED',
        });
        expect(getOperation(provider)?.status).toBe('generated');
      });
    });

    describe('submission failure', () => {
      it.each([
        ['the network response is lost', apiError('NETWORK_ERROR')],
        [
          'the submit endpoint returns HTTP 400',
          submissionRefusal('SUBMIT_FAILED', 400),
        ],
      ] as const)('opens a paid pack when %s', async (_label, error) => {
        const { provider, api, subscribe } = setupHappyPurchase();
        api.submitTransaction.mockRejectedValue(error);
        api.getPackStatus.mockResolvedValue(packStatus({ isPaid: true }));
        const statuses = recordStatuses(subscribe);

        const card = await provider.completePack(purchase);

        expect(api.getPackStatus).toHaveBeenCalledWith({ memo: MEMO });
        expect(card?.mint).toBe(CARD_MINT);
        expect(statuses).toStrictEqual(['submitted', 'paid', 'opened']);
        expect(getOperation(provider)?.status).toBe('opened');
      });

      it.each([
        submissionRefusal('SUBMIT_FAILED', 400),
        submissionRefusal('SUBMIT_FAILED', 409),
        submissionRefusal('RATE_LIMITED', 429),
      ])(
        'keeps a submission ambiguous after HTTP $status until status reconciliation',
        async (refusal) => {
          const { api, provider } = setupHappyPurchase();
          api.submitTransaction.mockRejectedValue(refusal);
          api.getPackStatus.mockResolvedValue(packStatus());

          const run = provider.completePack(purchase);

          await expect(run).rejects.toBe(refusal);
          expect(getOperation(provider)).toMatchObject({
            status: 'submitted',
            error: { code: refusal.code },
          });
          expect(api.openPack).not.toHaveBeenCalled();
        },
      );

      it('keeps the purchase submitted and rethrows a server-side submission failure', async () => {
        const context = setupHappyPurchase();
        context.api.submitTransaction.mockRejectedValue(
          apiError('SUBMIT_FAILED', 500),
        );
        context.api.getPackStatus.mockResolvedValue(packStatus());

        await expect(
          context.provider.completePack(purchase),
        ).rejects.toMatchObject({ code: 'SUBMIT_FAILED' });

        expect(getOperation(context.provider)).toStrictEqual(
          submittedOperation({
            signature: PURCHASE_SIGNATURE,
            error: { code: 'SUBMIT_FAILED' },
          }),
        );
        expect(context.api.openPack).not.toHaveBeenCalled();
        expect(writtenStates(context)).not.toContain(SIGNED_PURCHASE_TX);
      });

      it('keeps the purchase submitted when the pack status is unavailable too', async () => {
        const { api, provider } = setupHappyPurchase();
        api.submitTransaction.mockRejectedValue(apiError('NETWORK_ERROR'));
        api.getPackStatus.mockRejectedValue(apiError('NETWORK_ERROR'));

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'NETWORK_ERROR',
        });

        expect(getOperation(provider)?.status).toBe('submitted');
      });

      it('opens a submitted purchase on retry without signing or submitting again', async () => {
        const { api, provider, handleRequest } = setupHappyPurchase();
        api.submitTransaction.mockRejectedValueOnce(
          apiError('SUBMIT_FAILED', 500),
        );
        api.getPackStatus.mockResolvedValue(packStatus());
        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'SUBMIT_FAILED',
        });

        await provider.completePack(purchase);

        expect(handleRequest).toHaveBeenCalledTimes(1);
        expect(api.submitTransaction).toHaveBeenCalledTimes(1);
        expect(getOperation(provider)?.status).toBe('opened');
      });
    });

    describe('opening', () => {
      it('marks the pack paid when PackPartner is sending the card', async () => {
        const { api, subscribe, provider, handleRequest } =
          setupHappyPurchase(submittedOperation());
        api.openPack
          .mockResolvedValueOnce(pending('SEND_PENDING'))
          .mockResolvedValueOnce(awarded());
        const statuses = recordStatuses(subscribe);

        await provider.completePack(purchase);

        expect(statuses).toStrictEqual(['paid', 'opened']);
        expect(handleRequest).not.toHaveBeenCalled();
        expect(api.submitTransaction).not.toHaveBeenCalled();
      });

      it('keeps polling while the purchase is not on-chain yet (404)', async () => {
        const { api, provider, sleep } = setupHappyPurchase(
          submittedOperation({ status: 'paid' }),
        );
        api.openPack
          .mockRejectedValueOnce(apiError('OPEN_PENDING', 404))
          .mockResolvedValueOnce(awarded());

        const card = await provider.completePack(purchase);

        expect(card?.mint).toBe(CARD_MINT);
        expect(api.openPack).toHaveBeenCalledTimes(2);
        expect(sleep).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['paid', false, 'paid'],
        ['submitted', true, 'paid'],
        ['submitted', false, 'submitted'],
      ] as const)(
        'after exhausted polls, journal=%s and partner paid=%s leave the pack %s',
        async (status, isPaid, expected) => {
          const { provider, api, sleep } = setupPurchases(
            submittedOperation({ status }),
          );
          api.openPack.mockResolvedValue(pending());
          api.getPackStatus.mockResolvedValue(packStatus({ isPaid }));

          const run = provider.completePack(purchase);

          await expect(run).rejects.toMatchObject({
            code: 'OPEN_PENDING',
            retryable: true,
          });
          expect(api.openPack).toHaveBeenCalledTimes(OPEN_POLL_ATTEMPTS);
          expect(sleep).toHaveBeenCalledTimes(OPEN_POLL_ATTEMPTS - 1);
          expect(getOperation(provider)).toMatchObject({
            status: expected,
            error: { code: 'OPEN_PENDING' },
          });
        },
      );

      it('stores other openPack errors on the operation', async () => {
        const { api, provider } = setupPurchases(
          submittedOperation({ status: 'paid' }),
        );
        api.openPack.mockRejectedValue(apiError('RATE_LIMITED', 429));

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'RATE_LIMITED',
        });

        expect(getOperation(provider)).toMatchObject({
          status: 'paid',
          error: { code: 'RATE_LIMITED' },
        });
      });
    });

    describe.each([
      { trigger: 'openPack returns HTTP 400', age: 10 * MINUTE, openCalls: 1 },
      {
        trigger: 'the opening window has passed',
        age: OPEN_WINDOW + 1,
        openCalls: 0,
      },
    ])('status reconciliation when $trigger', ({ age, openCalls }) => {
      const setupSettlement = (
        journalStatus: 'paid' | 'submitted',
        response: Partial<PackStatus>,
      ): Setup => {
        const context = setupPurchases(
          submittedOperation({ status: journalStatus }),
        );
        context.clock.now = NOW + age;
        context.api.openPack.mockRejectedValue(apiError('NOT_FOUND', 400));
        context.api.getPackStatus.mockResolvedValue(packStatus(response));
        return context;
      };

      it.each(['submitted', 'paid'] as const)(
        'records delivery of a %s pack and refreshes the owned collection',
        async (journalStatus) => {
          const { provider, api, invalidateQueries } = setupSettlement(
            journalStatus,
            {
              isPaid: true,
              isDelivered: true,
              mint: CARD_MINT,
              rarity: 'epic',
              insuredValue: 300,
            },
          );

          const card = await provider.completePack(purchase);

          expect(card).toStrictEqual({
            mint: CARD_MINT,
            name: PACK.name,
            insuredValue: 300,
            rarity: 'epic',
            memo: MEMO,
            packCode: PACK.code,
            acquiredAt: NOW + age,
            buyback: { status: 'unknown' },
          });
          expect(getOperation(provider)).toMatchObject({
            status: 'opened',
            mint: CARD_MINT,
            result: card,
          });
          expect(invalidateQueries).toHaveBeenCalledWith(OWNED_CARDS_FAMILY);
          expect(api.getBuybackAvailability).not.toHaveBeenCalled();
        },
      );

      it('fails a refunded pack without refreshing the collection', async () => {
        const { provider, invalidateQueries } = setupSettlement('paid', {
          isPaid: true,
          isRefunded: true,
        });

        const run = provider.completePack(purchase);

        await expect(run).rejects.toMatchObject({ code: 'PACK_FAILED' });
        expect(getOperation(provider)?.status).toBe('failed');
        expect(invalidateQueries).not.toHaveBeenCalled();
      });

      it.each([
        ['submitted', false, 'submitted'],
        ['submitted', true, 'paid'],
        ['paid', false, 'paid'],
        ['paid', true, 'paid'],
      ] as const)(
        'journal=%s and partner paid=%s leave the pack %s',
        async (journal, isPaid, expected) => {
          const { provider, api, sleep } = setupSettlement(journal, { isPaid });

          const run = provider.completePack(purchase);

          await expect(run).rejects.toMatchObject({
            code: 'OPEN_PENDING',
            retryable: true,
          });
          expect(getOperation(provider)).toMatchObject({
            status: expected,
            error: { code: 'OPEN_PENDING' },
          });
          expect(api.getPackStatus).toHaveBeenCalledWith({ memo: MEMO });
          expect(api.openPack).toHaveBeenCalledTimes(openCalls);
          expect(sleep).not.toHaveBeenCalled();
        },
      );
    });

    it.each([0, 1])(
      'keeps an unpaid pack submitted when openPack returns HTTP 400 at the deadline + %i ms',
      async (elapsed) => {
        const { provider, api, clock } = setupPurchases(submittedOperation());
        clock.now = NOW + OPEN_WINDOW;
        api.openPack.mockImplementation(async () => {
          clock.now += elapsed;
          throw apiError('NOT_FOUND', 400);
        });
        api.getPackStatus.mockResolvedValue(packStatus());

        const run = provider.completePack(purchase);

        await expect(run).rejects.toMatchObject({
          code: 'OPEN_PENDING',
          retryable: true,
        });
        expect(api.openPack).toHaveBeenCalledTimes(1);
        expect(getOperation(provider)?.status).toBe('submitted');
      },
    );

    describe('terminal', () => {
      it('returns the result of an opened pack without any call', async () => {
        const card = {
          mint: CARD_MINT,
          name: PACK.name,
          memo: MEMO,
          packCode: PACK.code,
          acquiredAt: NOW,
          buyback: { status: 'unknown' as const },
        };
        const { provider, handleRequest, api } = setupPurchases(
          buildOperation({
            status: 'opened',
            transaction: undefined,
            mint: CARD_MINT,
            result: card,
          }),
        );

        const result = await provider.completePack(purchase);

        expect(result).toStrictEqual(card);
        expect(handleRequest).not.toHaveBeenCalled();
        expect(api.openPack).not.toHaveBeenCalled();
        expect(api.getPackStatus).not.toHaveBeenCalled();
      });

      it.each([
        ['opened', 'NOT_FOUND', CARD_MINT],
        ['expired', 'PACK_EXPIRED', undefined],
        ['failed', 'PACK_FAILED', undefined],
      ] as const)(
        'rejects a %s pack without a result with %s',
        async (status, code, mint) => {
          const { provider, api, handleRequest } = setupPurchases(
            submittedOperation({ status, mint }),
          );

          const run = provider.completePack(purchase);

          await expect(run).rejects.toMatchObject({ code });
          expect(api.openPack).not.toHaveBeenCalled();
          expect(handleRequest).not.toHaveBeenCalled();
        },
      );

      it('rejects an unknown memo', async () => {
        const { provider } = setup();

        await expect(provider.completePack(purchase)).rejects.toMatchObject({
          code: 'NOT_FOUND',
        });
      });
    });
  });

  describe('completePacks', () => {
    const batchOperation = (
      memo: string,
      memos: string[],
    ): PackPartnerPackOperation =>
      buildOperation({ memo, batchMemos: memos, batchId: BATCH_ID });

    it('stops a batch when the injected transaction validator rejects its memos', async () => {
      const memos = [MEMO, SECOND_MEMO];
      const operations = memos.map((memo, index) => ({
        ...batchOperation(memo, memos),
        transaction: wireWithMemo(memos[1 - index]),
      }));
      const { getBlockhashForMemo, provider, handleRequest, api } =
        setupPurchases(...operations);

      getBlockhashForMemo.mockImplementation(() => {
        throw createPackPartnerError({ code: 'INVALID_RESPONSE' });
      });

      const run = provider.completePacks(purchase);

      await expect(run).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
      expect(getBlockhashForMemo).toHaveBeenCalledWith(
        operations[0].transaction,
        MEMO,
      );
      expect(handleRequest).not.toHaveBeenCalled();
      expect(api.submitTransaction).not.toHaveBeenCalled();
    });

    it('pays and opens every pack of the batch with its card as result', async () => {
      const memos = [MEMO, SECOND_MEMO];
      const context = setupPurchases(
        ...memos.map((memo) => batchOperation(memo, memos)),
      );
      mockHappyPurchase(context);
      context.api.openPack.mockImplementation(async ({ memo }) =>
        awarded(memo === MEMO ? CARD_MINT : OTHER_MINT),
      );

      await context.provider.completePacks(purchase);

      expect(context.handleRequest).toHaveBeenCalledTimes(2);
      expect(getOperation(context.provider)?.result).toMatchObject({
        mint: CARD_MINT,
        batchId: BATCH_ID,
      });
      expect(getOperation(context.provider, SECOND_MEMO)?.result).toMatchObject(
        { mint: OTHER_MINT, batchId: BATCH_ID },
      );
      expect(context.invalidateQueries.mock.calls).toStrictEqual([
        [OWNED_CARDS_FAMILY],
        [OWNED_CARDS_FAMILY],
      ]);
    });

    it('stops signing the remaining packs after a rejection while signed packs still open', async () => {
      const memos = Array.from({ length: 5 }, (_, index) => `memo-${index}`);
      const context = setupPurchases(
        ...memos.map((memo) => batchOperation(memo, memos)),
      );
      mockHappyPurchase(context);
      const rejected = createDeferredPromise<void>();
      context.subscribe((state) => {
        if (
          state.operations[ACCOUNT.address]?.[memos[0]]?.error?.code ===
          'SIGNING_REJECTED'
        )
          rejected.resolve();
      });
      const signing = createDeferredPromise<void>();
      context.handleRequest.mockImplementation(async () => {
        await signing.promise;
        return {
          signedTransaction: SIGNED_PURCHASE_TX,
          signature: PURCHASE_SIGNATURE,
        };
      });
      context.handleRequest.mockRejectedValueOnce(new Error('User rejected'));
      const run = context.provider.completePacks({
        account: ACCOUNT,
        memo: memos[0],
      });
      await rejected.promise;
      signing.resolve();

      await expect(run).rejects.toMatchObject({ code: 'SIGNING_REJECTED' });

      expect(context.handleRequest).toHaveBeenCalledTimes(4);
      expect(
        memos.map((memo) => getOperation(context.provider, memo)?.status),
      ).toStrictEqual(['generated', 'opened', 'opened', 'opened', 'generated']);
      expect(getOperation(context.provider, memos[4])).toStrictEqual(
        batchOperation(memos[4], memos),
      );
    });

    it('rejects an unknown memo', async () => {
      const { provider } = setup();

      await expect(provider.completePacks(purchase)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('markPackRevealed', () => {
    const opened = buildOperation({
      status: 'opened',
      transaction: undefined,
      mint: CARD_MINT,
    });

    it('marks an opened pack revealed, then its reveal completed', () => {
      const { provider } = setupPurchases(opened);

      provider.markPackRevealed(purchase);
      const revealed = getOperation(provider);
      provider.markPackRevealed({ ...purchase, completed: true });

      expect(revealed).toStrictEqual({ ...opened, revealed: true });
      expect(getOperation(provider)).toStrictEqual({
        ...opened,
        revealed: true,
        revealCompleted: true,
      });
    });

    it('leaves a pack that is not opened untouched', () => {
      const operation = submittedOperation();
      const { provider } = setupPurchases(operation);

      provider.markPackRevealed({ ...purchase, completed: true });

      expect(getOperation(provider)).toStrictEqual(operation);
    });
  });

  describe('dismissOperation', () => {
    it('removes a terminal operation and the empty account entry', () => {
      const { provider } = setupPurchases(
        buildOperation({ status: 'opened', mint: CARD_MINT }),
      );

      provider.dismissOperation(purchase);

      expect(provider.state.operations).toStrictEqual({});
    });

    it.each(['submitted', 'paid'] as const)(
      'keeps a %s operation whose payment may be in flight',
      (status) => {
        const operation = submittedOperation({ status });
        const { provider } = setupPurchases(operation);

        provider.dismissOperation(purchase);

        expect(getOperation(provider)).toStrictEqual(operation);
      },
    );

    it('abandons the unsigned packs of a batch and keeps the others', () => {
      const memos = [MEMO, SECOND_MEMO, 'opened-memo'];
      const opened = buildOperation({
        memo: 'opened-memo',
        batchMemos: memos,
        status: 'opened',
        transaction: undefined,
      });
      const { provider } = setupPurchases(
        buildOperation({ batchMemos: memos }),
        buildOperation({ memo: SECOND_MEMO, batchMemos: memos }),
        opened,
      );

      provider.dismissOperation(purchase);

      expect(provider.state.operations[ACCOUNT.address]).toStrictEqual({
        'opened-memo': opened,
      });
    });

    it('ignores an unknown memo', () => {
      const state = stateFor({ operations: [buildOperation()] });
      const { provider } = setup({ state });

      provider.dismissOperation({ account: ACCOUNT, memo: 'unknown' });

      expect(provider.state).toStrictEqual(state);
    });
  });

  const cardForSale = { mint: CARD_MINT, expectedAmount: SALE_AMOUNT };
  const saleRequest = { account: ACCOUNT, ...cardForSale };
  const saleResult = {
    mint: CARD_MINT,
    amount: SALE_AMOUNT,
    signature: SALE_SIGNATURE,
  };
  const confirmedBuyback = {
    exists: true,
    isComplete: true,
    signature: SALE_SIGNATURE,
    amount: SALE_AMOUNT,
  };
  const unsettledBuyback = { exists: true, isComplete: false };

  const setupSales = (...sales: PackPartnerBuybackOperation[]): Setup =>
    setup({ state: stateFor({ sales }) });

  const setupHappySale = (...sales: PackPartnerBuybackOperation[]): Setup => {
    const context = setupSales(...sales);
    mockHappySale(context);
    return context;
  };

  describe('recoverOperations', () => {
    it('marks a submitted purchase failed when Solana confirms the payment failed', async () => {
      const { provider, api, readSignature, handleRequest } = setupPurchases(
        submittedOperation({ signature: PURCHASE_SIGNATURE }),
      );
      readSignature.mockResolvedValue('failed');

      await provider.recoverOperations({ address: ACCOUNT.address });

      expect(getOperation(provider)?.status).toBe('failed');
      expect(api.openPack).not.toHaveBeenCalled();
      expect(api.submitTransaction).not.toHaveBeenCalled();
      expect(handleRequest).not.toHaveBeenCalled();
    });

    it('resumes submitted and paid purchases by memo without signing or submitting', async () => {
      const context = setupPurchases(
        submittedOperation(),
        submittedOperation({ memo: SECOND_MEMO, status: 'paid' }),
      );
      mockHappyPurchase(context);
      context.api.openPack.mockImplementation(async ({ memo }) =>
        awarded(memo === MEMO ? CARD_MINT : OTHER_MINT),
      );

      await context.provider.recoverOperations(ACCOUNT);

      expect(context.handleRequest).not.toHaveBeenCalled();
      expect(context.api.submitTransaction).not.toHaveBeenCalled();
      expect(getOperation(context.provider)).toMatchObject({
        status: 'opened',
        result: { mint: CARD_MINT },
      });
      expect(getOperation(context.provider, SECOND_MEMO)).toMatchObject({
        status: 'opened',
        result: { mint: OTHER_MINT },
      });
    });

    it('expires stale generated operations and leaves fresh ones untouched', async () => {
      const fresh = buildOperation({
        memo: SECOND_MEMO,
        createdAt: NOW,
      });
      const { provider, handleRequest, readBlockhashValidity } = setupPurchases(
        buildOperation(),
        fresh,
      );
      readBlockhashValidity
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      await provider.recoverOperations(ACCOUNT);

      expect(handleRequest).not.toHaveBeenCalled();
      expect(getOperation(provider)?.status).toBe('expired');
      expect(getOperation(provider)?.transaction).toBeUndefined();
      expect(getOperation(provider, SECOND_MEMO)).toStrictEqual(fresh);
    });

    it('does not expire a generated operation being signed', async () => {
      const { provider, clock, handleRequest } = setupHappyPurchase();
      const signing = createDeferredPromise<unknown>();
      handleRequest.mockReturnValueOnce(signing.promise);
      const run = provider.completePack(purchase);
      clock.now = NOW + 10 * MINUTE;

      await provider.recoverOperations(ACCOUNT);
      expect(getOperation(provider)?.status).toBe('generated');
      signing.resolve({
        signedTransaction: SIGNED_PURCHASE_TX,
        signature: PURCHASE_SIGNATURE,
      });
      await run;

      expect(handleRequest).toHaveBeenCalledTimes(1);
      expect(getOperation(provider)?.status).toBe('opened');
    });

    it('never throws when every call fails', async () => {
      const { provider, api } = setup({
        state: stateFor({
          operations: [
            submittedOperation(),
            submittedOperation({ memo: SECOND_MEMO, status: 'paid' }),
          ],
          sales: [buildSale()],
        }),
      });
      api.getPackStatus.mockRejectedValue(new Error('boom'));
      api.openPack.mockRejectedValue(new Error('boom'));
      api.checkBuyback.mockRejectedValue(new Error('boom'));

      await expect(
        provider.recoverOperations(ACCOUNT),
      ).resolves.toBeUndefined();

      expect(getOperation(provider)).toMatchObject({
        status: 'submitted',
        error: { code: 'UNKNOWN' },
      });
      expect(getOperation(provider, SECOND_MEMO)?.status).toBe('paid');
      expect(getSale(provider)).toStrictEqual(buildSale());
      expect(api.submitTransaction).not.toHaveBeenCalled();
    });

    it('does nothing for an address without a journal', async () => {
      const { provider } = setup();

      await provider.recoverOperations(ACCOUNT);

      expect(provider.state).toStrictEqual(getDefaultPackPartnerState());
    });

    it('limits recovery work across account journals', async () => {
      const sales = Array.from({ length: 4 }, (_, index) =>
        buildSale({ mint: `mint-${index}` }),
      );
      const { provider, api } = setup({
        state: {
          sales: {
            ...stateFor({ sales }).sales,
            ...stateFor({ sales, address: OTHER_ACCOUNT.address }).sales,
          },
        },
      });
      const entered = createDeferredPromise<void>();
      const release = createDeferredPromise<void>();
      api.checkBuyback.mockImplementation(async () => {
        if (api.checkBuyback.mock.calls.length === 4) entered.resolve();
        await release.promise;
        return { exists: false, isComplete: false };
      });

      const recovery = Promise.all([
        provider.recoverOperations(ACCOUNT),
        provider.recoverOperations(OTHER_ACCOUNT),
      ]);
      await entered.promise;
      const beforeRelease = api.checkBuyback.mock.calls.length;
      release.resolve();
      await recovery;

      expect(beforeRelease).toBe(4);
      expect(api.checkBuyback).toHaveBeenCalledTimes(8);
    });

    it('shares an in-flight check with a concurrent sell request', async () => {
      const { provider, api, handleRequest } = setupSales(buildSale());
      const check =
        createDeferredPromise<
          Awaited<ReturnType<PackPartnerApi['checkBuyback']>>
        >();
      api.checkBuyback.mockReturnValue(check.promise);
      const recovery = provider.recoverOperations(ACCOUNT);
      const sale = provider.sellCard(saleRequest);

      check.resolve({
        exists: true,
        isComplete: true,
        signature: SALE_SIGNATURE,
      });
      const [, result] = await Promise.all([recovery, sale]);

      expect(result).toStrictEqual(saleResult);
      expect(api.checkBuyback).toHaveBeenCalledTimes(1);
      expect(api.createBuyback).not.toHaveBeenCalled();
      expect(handleRequest).not.toHaveBeenCalled();
    });
  });

  describe.each(['recoverOperations', 'checkSales'] as const)(
    '%s reconciles pending buybacks',
    (method) => {
      const wallet = { address: ACCOUNT.address };

      it('completes a pending buyback PackPartner confirmed and refreshes the reads, without signing', async () => {
        const { provider, api, clock, handleRequest, invalidateQueries } =
          setupSales(buildSale());
        api.checkBuyback.mockResolvedValue(confirmedBuyback);
        clock.now = NOW + MINUTE;

        await provider[method](wallet);

        expect(api.checkBuyback).toHaveBeenCalledWith({
          memo: SALE_MEMO,
        });
        expect(getSale(provider)).toStrictEqual(
          buildSale({ status: 'completed', updatedAt: NOW + MINUTE }),
        );
        expect(invalidateQueries.mock.calls).toStrictEqual([
          [OWNED_CARDS_FAMILY],
          [OFFER_FAMILY],
        ]);
        expect(handleRequest).not.toHaveBeenCalled();
        expect(api.createBuyback).not.toHaveBeenCalled();
        expect(api.submitTransaction).not.toHaveBeenCalled();
      });

      it('deletes a pending buyback never handed to PackPartner without checking it', async () => {
        const { provider, api } = setupSales(
          buildSale({ submissionAttempted: false, signature: undefined }),
        );

        await provider[method](wallet);

        expect(provider.state.sales).toStrictEqual({});
        expect(api.checkBuyback).not.toHaveBeenCalled();
      });

      it('deletes a pending buyback after a finalized failure, without starting a new sale', async () => {
        const { provider, api, invalidateQueries, readSignature } =
          setupSales(buildSale());
        readSignature.mockResolvedValue('failed');
        api.checkBuyback.mockResolvedValue({
          exists: false,
          isComplete: false,
        });

        await provider[method](wallet);

        expect(provider.state.sales).toStrictEqual({});
        expect(api.getBuybackAvailability).not.toHaveBeenCalled();
        expect(api.createBuyback).not.toHaveBeenCalled();
        expect(invalidateQueries).not.toHaveBeenCalled();
      });

      it('keeps a buyback PackPartner has not settled yet', async () => {
        const { provider, api } = setupSales(buildSale());
        api.checkBuyback.mockResolvedValue(unsettledBuyback);

        await expect(provider[method](wallet)).resolves.toBeUndefined();

        expect(getSale(provider)).toStrictEqual(buildSale());
      });

      it('skips a buyback whose sale is in flight', async () => {
        const { provider, api } = setupHappySale();
        const submission =
          createDeferredPromise<
            Awaited<ReturnType<PackPartnerApi['submitTransaction']>>
          >();
        const submitting = createDeferredPromise<void>();
        api.submitTransaction.mockImplementation(async () => {
          submitting.resolve();
          return submission.promise;
        });
        const sale = provider.sellCard(saleRequest);
        await submitting.promise;

        await provider[method](wallet);
        submission.resolve({
          signature: SALE_SIGNATURE,
          confirmationStatus: 'confirmed',
        });
        await sale;

        expect(api.checkBuyback).not.toHaveBeenCalled();
        expect(api.createBuyback).toHaveBeenCalledTimes(1);
        expect(getSale(provider)?.status).toBe('completed');
      });
    },
  );

  describe('checkSales', () => {
    it.each([
      ['another owner', { address: OTHER_ACCOUNT.address }],
      ['another mint', { mint: OTHER_MINT }],
      ['a zero payout', { amount: '0' }],
    ] as const)(
      'keeps a sale pending when the partner confirms %s',
      async (_reason, fields) => {
        const { provider, api } = setupSales(buildSale());
        api.checkBuyback.mockResolvedValue({
          exists: true,
          isComplete: true,
          ...fields,
        });

        await provider.checkSales(ACCOUNT);

        expect(getSale(provider)?.status).toBe('pending');
      },
    );

    it('records the refund and signature PackPartner confirmed', async () => {
      const { provider, api } = setupSales(buildSale({ signature: undefined }));
      api.checkBuyback.mockResolvedValue({
        ...confirmedBuyback,
        signature: 'confirmed-signature',
        amount: '19000000',
      });

      await provider.checkSales(ACCOUNT);

      expect(getSale(provider)).toStrictEqual(
        buildSale({
          status: 'completed',
          amount: '19000000',
          signature: 'confirmed-signature',
        }),
      );
    });

    it('checks only pending buybacks', async () => {
      const sold = buildSale({
        mint: OTHER_MINT,
        memo: 'sold-memo',
        status: 'completed',
      });
      const { provider, api } = setupSales(buildSale(), sold);
      api.checkBuyback.mockResolvedValue(unsettledBuyback);

      await provider.checkSales(ACCOUNT);

      expect(api.checkBuyback.mock.calls).toStrictEqual([
        [{ memo: SALE_MEMO }],
      ]);
      expect(getSale(provider, OTHER_MINT)).toStrictEqual(sold);
    });

    it('never throws and keeps the buyback pending when the check fails', async () => {
      const { provider, api } = setupSales(buildSale());
      api.checkBuyback.mockRejectedValue(new Error('boom'));

      await expect(provider.checkSales(ACCOUNT)).resolves.toBeUndefined();

      expect(getSale(provider)).toStrictEqual(buildSale());
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('neither resumes nor waits on purchases', async () => {
      const { provider, api } = setup({
        state: stateFor({
          operations: [
            submittedOperation(),
            submittedOperation({ memo: SECOND_MEMO, status: 'paid' }),
          ],
          sales: [buildSale()],
        }),
      });
      const opening = createDeferredPromise<OpenPackResult>();
      const openingRequested = createDeferredPromise<void>();
      api.openPack.mockImplementation(async () => {
        openingRequested.resolve();
        return opening.promise;
      });
      api.checkBuyback.mockResolvedValue(confirmedBuyback);
      const openingPack = provider.completePack(purchase);
      await openingRequested.promise;

      await provider.checkSales(ACCOUNT);

      expect(getSale(provider)?.status).toBe('completed');
      expect(api.openPack.mock.calls).toStrictEqual([[{ memo: MEMO }]]);
      expect(api.getPackStatus).toHaveBeenCalledWith({
        memo: SALE_MEMO,
      });
      expect(getOperation(provider)?.status).toBe('submitted');
      expect(getOperation(provider, SECOND_MEMO)).toStrictEqual(
        submittedOperation({ memo: SECOND_MEMO, status: 'paid' }),
      );
      opening.resolve(awarded());
      await openingPack;
    });

    it('checks only the sales of the given address', async () => {
      const state = stateFor({ sales: [buildSale()] });
      const { provider, api } = setup({ state });

      await provider.checkSales(OTHER_ACCOUNT);

      expect(provider.state).toStrictEqual(state);
      expect(api.checkBuyback).not.toHaveBeenCalled();
    });
  });

  describe('sellCard', () => {
    it.each([
      [false, 'OFFER_CHANGED'],
      [undefined, 'NETWORK_ERROR'],
    ] as const)(
      'requires a valid sale blockhash before signing (%p)',
      async (validity, code) => {
        const { provider, api, handleRequest, readBlockhashValidity } =
          setupHappySale();
        readBlockhashValidity.mockResolvedValue(validity);

        const sale = provider.sellCard(saleRequest);

        await expect(sale).rejects.toMatchObject({ code });
        expect(handleRequest).not.toHaveBeenCalled();
        expect(api.submitTransaction).not.toHaveBeenCalled();
      },
    );

    it('stops a sale when the injected transaction validator rejects its recovery memo', async () => {
      const { provider, api, getBlockhashForMemo, handleRequest } =
        setupHappySale();
      api.createBuyback.mockResolvedValue({
        transaction: wireWithMemo(MEMO),
        memo: SALE_MEMO,
        amount: SALE_AMOUNT,
      });

      getBlockhashForMemo.mockImplementation(() => {
        throw createPackPartnerError({ code: 'INVALID_RESPONSE' });
      });

      const sale = provider.sellCard(saleRequest);

      await expect(sale).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
      expect(getBlockhashForMemo).toHaveBeenCalledWith(
        wireWithMemo(MEMO),
        SALE_MEMO,
      );
      expect(handleRequest).not.toHaveBeenCalled();
      expect(api.submitTransaction).not.toHaveBeenCalled();
    });

    it('re-checks the offer, signs the API transaction and completes the sale', async () => {
      const context = setupHappySale();

      const result = await context.provider.sellCard({
        ...saleRequest,
        nftStandard: 'pnft',
      });

      expect(result).toStrictEqual(saleResult);
      expect(context.api.getBuybackAvailability).toHaveBeenCalledWith({
        mint: CARD_MINT,
      });
      expect(context.api.createBuyback).toHaveBeenCalledWith({
        playerAddress: ACCOUNT.address,
        mint: CARD_MINT,
      });
      expect(context.handleRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'signPackPartnerBuyback',
            params: {
              accountId: ACCOUNT.id,
              transaction: SALE_TX,
              scope: SolScope.Mainnet,
              context: {
                amount: SALE_AMOUNT,
                assetAddress: CARD_MINT,
                expectedStandard: 'pnft',
              },
            },
          }),
        }),
      );
      expect(context.api.submitTransaction).toHaveBeenCalledWith({
        signedTransaction: SIGNED_SALE_TX,
      });
    });

    it('stores the completed buyback and refreshes the owned-card and offer reads', async () => {
      const { provider, invalidateQueries } = setupHappySale();

      await provider.sellCard(saleRequest);

      expect(getSale(provider)).toStrictEqual(
        buildSale({ status: 'completed' }),
      );
      expect(invalidateQueries.mock.calls).toStrictEqual([
        [OWNED_CARDS_FAMILY],
        [OFFER_FAMILY],
      ]);
    });

    it.each(refreshFailures)(
      'resolves with the sale and logs when the read refresh %s',
      async (_label, failRefresh) => {
        const { provider, invalidateQueries } = setupHappySale();
        const logged = createDeferredPromise<void>();
        loggerErrorSpy.mockImplementation(() => logged.resolve());
        failRefresh(invalidateQueries);

        const result = await provider.sellCard(saleRequest);
        await logged.promise;

        expect(result.signature).toBe(SALE_SIGNATURE);
        expect(getSale(provider)?.status).toBe('completed');
        expect(loggerErrorSpy).toHaveBeenCalledWith(
          expect.any(Error),
          REFRESH_FAILURE_MESSAGE,
        );
      },
    );

    it('records the buyback pending before signing and attempted before submitting', async () => {
      const { provider, api, handleRequest } = setupHappySale();
      let atSigning: PackPartnerBuybackOperation | undefined;
      let atSubmission: PackPartnerBuybackOperation | undefined;
      handleRequest.mockImplementation(async () => {
        atSigning = getSale(provider);
        return {
          signedTransaction: SIGNED_SALE_TX,
          signature: SALE_SIGNATURE,
        };
      });
      api.submitTransaction.mockImplementation(async () => {
        atSubmission = getSale(provider);
        return {
          signature: SALE_SIGNATURE,
          confirmationStatus: 'confirmed',
        };
      });

      await provider.sellCard(saleRequest);

      expect(atSigning).toStrictEqual(
        buildSale({ submissionAttempted: false, signature: undefined }),
      );
      expect(atSubmission).toStrictEqual(buildSale());
    });

    it('never writes the signed buyback to state', async () => {
      const context = setupHappySale();

      await context.provider.sellCard(saleRequest);

      expect(context.snapshots.length).toBeGreaterThan(0);
      expect(writtenStates(context)).not.toContain(SIGNED_SALE_TX);
      expect(writtenStates(context)).not.toContain('signedTransaction');
    });

    it('passes an unknown standard to the Snap by default', async () => {
      const { provider, handleRequest } = setupHappySale();

      await provider.sellCard({
        ...saleRequest,
        expectedAmount: '19000000',
      });

      expect(handleRequest).toHaveBeenCalledWith(buybackSnapContext('unknown'));
    });

    describe('offer checks', () => {
      it.each([
        ['unavailable', { available: false }, 'BUYBACK_UNAVAILABLE'],
        [
          'below the confirmed amount',
          { available: true, amount: '19000000' },
          'OFFER_CHANGED',
        ],
      ] as const)(
        'refreshes the offer without signing when it is %s',
        async (_reason, offer, code) => {
          const { provider, api, handleRequest, invalidateQueries } =
            setupHappySale();
          api.getBuybackAvailability.mockResolvedValue(offer);

          const sale = provider.sellCard(saleRequest);

          await expect(sale).rejects.toMatchObject({ code, retryable: false });
          expect(api.createBuyback).not.toHaveBeenCalled();
          expect(handleRequest).not.toHaveBeenCalled();
          expect(invalidateQueries.mock.calls).toStrictEqual([[OFFER_FAMILY]]);
          expect(provider.state.sales).toStrictEqual({});
        },
      );

      it.each([
        ['lower', '19000000'],
        ['zero', '0'],
      ])(
        'signs nothing and refreshes the offer read when the refund is %s',
        async (_label, refundAmount) => {
          const { provider, api, handleRequest, invalidateQueries } =
            setupHappySale();
          api.createBuyback.mockResolvedValue({
            transaction: SALE_TX,
            amount: refundAmount,
            memo: SALE_MEMO,
          });

          await expect(provider.sellCard(saleRequest)).rejects.toMatchObject({
            code: 'OFFER_CHANGED',
          });

          expect(handleRequest).not.toHaveBeenCalled();
          expect(api.submitTransaction).not.toHaveBeenCalled();
          expect(provider.state.sales).toStrictEqual({});
          expect(invalidateQueries.mock.calls).toStrictEqual([[OFFER_FAMILY]]);
        },
      );

      it('signs nothing without a confirmed amount', async () => {
        const { provider, handleRequest } = setupHappySale();

        await expect(
          provider.sellCard({ ...saleRequest, expectedAmount: '' }),
        ).rejects.toMatchObject({ code: 'OFFER_CHANGED' });

        expect(handleRequest).not.toHaveBeenCalled();
      });
    });

    describe('signing and submission', () => {
      it('deletes the buyback when signing fails', async () => {
        const { provider, api, handleRequest } = setupHappySale();
        handleRequest.mockRejectedValue(new Error('User rejected'));

        await expect(provider.sellCard(saleRequest)).rejects.toMatchObject({
          code: 'SIGNING_REJECTED',
        });

        expect(api.submitTransaction).not.toHaveBeenCalled();
        expect(provider.state.sales).toStrictEqual({});
      });

      it('completes the sale when the submission failed but PackPartner saw it', async () => {
        const { provider, api } = setupHappySale();
        api.submitTransaction.mockRejectedValue(apiError('NETWORK_ERROR'));
        api.checkBuyback.mockResolvedValue(confirmedBuyback);

        const result = await provider.sellCard(saleRequest);

        expect(api.checkBuyback).toHaveBeenCalledWith({
          memo: SALE_MEMO,
        });
        expect(result.signature).toBe(SALE_SIGNATURE);
        expect(getSale(provider)?.status).toBe('completed');
      });

      it('keeps the attempted buyback pending when the submission outcome is unknown', async () => {
        const context = setupHappySale();
        context.api.submitTransaction.mockRejectedValue(
          apiError('SUBMIT_FAILED', 500),
        );
        context.api.checkBuyback.mockResolvedValue(unsettledBuyback);

        await expect(
          context.provider.sellCard(saleRequest),
        ).rejects.toMatchObject({ code: 'SALE_PENDING', retryable: true });

        expect(getSale(context.provider)).toStrictEqual(buildSale());
        expect(writtenStates(context)).not.toContain(SIGNED_SALE_TX);
      });

      it('keeps the buyback pending when PackPartner only submitted it', async () => {
        const { provider, api } = setupHappySale();
        api.submitTransaction.mockResolvedValue({
          signature: SALE_SIGNATURE,
          confirmationStatus: 'submitted',
        });
        api.checkBuyback.mockResolvedValue(unsettledBuyback);

        await expect(provider.sellCard(saleRequest)).rejects.toMatchObject({
          code: 'SALE_PENDING',
          retryable: true,
        });

        expect(getSale(provider)).toStrictEqual(buildSale());
      });

      it.each([
        submissionRefusal('SUBMIT_FAILED', 400),
        submissionRefusal('RATE_LIMITED', 429),
      ])(
        'retains a buyback after HTTP $status when its status cannot be checked',
        async (refusal) => {
          const { provider, api } = setupHappySale();
          api.submitTransaction.mockRejectedValue(refusal);
          api.checkBuyback.mockRejectedValue(apiError('NETWORK_ERROR'));

          const sale = provider.sellCard(saleRequest);

          await expect(sale).rejects.toMatchObject({ code: 'SALE_PENDING' });
          expect(getSale(provider)).toMatchObject({
            status: 'pending',
            submissionAttempted: true,
          });
        },
      );
    });

    describe('pending buyback', () => {
      it('discards a buyback never handed to PackPartner and starts a new sale', async () => {
        const { provider, api } = setupHappySale(
          buildSale({
            memo: 'abandoned-memo',
            submissionAttempted: false,
            signature: undefined,
          }),
        );

        await provider.sellCard(saleRequest);

        expect(api.checkBuyback).not.toHaveBeenCalled();
        expect(api.createBuyback).toHaveBeenCalledTimes(1);
        expect(getSale(provider)).toStrictEqual(
          buildSale({ status: 'completed' }),
        );
      });

      it('completes a buyback PackPartner confirmed, without a new buyback', async () => {
        const { provider, api, handleRequest } = setupSales(buildSale());
        api.checkBuyback.mockResolvedValue(confirmedBuyback);

        const result = await provider.sellCard(saleRequest);

        expect(result).toStrictEqual(saleResult);
        expect(getSale(provider)?.status).toBe('completed');
        expect(api.createBuyback).not.toHaveBeenCalled();
        expect(handleRequest).not.toHaveBeenCalled();
      });

      it('deletes a buyback after a finalized failure and starts a new sale', async () => {
        const { provider, api, handleRequest, readSignature } = setupHappySale(
          buildSale({ memo: 'lost-memo' }),
        );
        readSignature.mockResolvedValue('failed');
        api.checkBuyback.mockResolvedValue({
          exists: false,
          isComplete: false,
        });

        await provider.sellCard(saleRequest);

        expect(api.checkBuyback).toHaveBeenCalledWith({
          memo: 'lost-memo',
        });
        expect(api.createBuyback).toHaveBeenCalledTimes(1);
        expect(handleRequest).toHaveBeenCalledTimes(1);
        expect(getSale(provider)).toStrictEqual(
          buildSale({ status: 'completed' }),
        );
      });

      it('refuses a new sale while PackPartner has not settled the pending one', async () => {
        const { provider, api } = setupSales(buildSale());
        api.checkBuyback.mockResolvedValue(unsettledBuyback);

        await expect(provider.sellCard(saleRequest)).rejects.toMatchObject({
          code: 'SALE_PENDING',
          retryable: true,
        });

        expect(api.createBuyback).not.toHaveBeenCalled();
        expect(getSale(provider)).toStrictEqual(buildSale());
      });

      it('fails with a sanitized retryable SALE_PENDING when the check fails', async () => {
        const { provider, api } = setupSales(buildSale());
        const checkError = apiError('NETWORK_ERROR');
        api.checkBuyback.mockRejectedValue(checkError);

        const sale = provider.sellCard(saleRequest);

        await expect(sale).rejects.toMatchObject({
          code: 'SALE_PENDING',
          retryable: true,
        });
        await expect(sale).rejects.not.toHaveProperty('cause');
        expect(api.createBuyback).not.toHaveBeenCalled();
        expect(getSale(provider)).toStrictEqual(buildSale());
      });
    });

    it('rejects a card already sold with NOT_FOUND', async () => {
      const { provider, api } = setupSales(buildSale({ status: 'completed' }));

      await expect(provider.sellCard(saleRequest)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });

      expect(api.getBuybackAvailability).not.toHaveBeenCalled();
      expect(api.createBuyback).not.toHaveBeenCalled();
    });

    it('shares concurrent sales of the same card', async () => {
      const { provider, api, handleRequest } = setupHappySale();

      const [first, second] = await Promise.all([
        provider.sellCard(saleRequest),
        provider.sellCard(saleRequest),
      ]);

      expect(first).toBe(second);
      expect(api.createBuyback).toHaveBeenCalledTimes(1);
      expect(handleRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('sellCards', () => {
    const invalidSelections: [
      string,
      { mint: string; expectedAmount: string }[],
    ][] = [
      ['an empty selection', []],
      ['a duplicated mint', [cardForSale, cardForSale]],
      ['a zero amount', [{ mint: CARD_MINT, expectedAmount: '0' }]],
      ['a decimal amount', [{ mint: CARD_MINT, expectedAmount: '19.55' }]],
      [
        'more cards than the multipack cap',
        Array.from({ length: MAX_MULTIPACK_COUNT + 1 }, (_, index) => ({
          mint: `mint-${index}`,
          expectedAmount: SALE_AMOUNT,
        })),
      ],
    ];

    it.each(invalidSelections)(
      'rejects %s without calling PackPartner',
      async (_label, cards) => {
        const { provider, api } = setup();

        await expect(
          provider.sellCards({ account: ACCOUNT, cards }),
        ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

        expect(api.getBuybackAvailability).not.toHaveBeenCalled();
      },
    );

    it('skips cards already sold and sells the others with their standard', async () => {
      const { provider, api, handleRequest } = setupHappySale(
        buildSale({ status: 'completed' }),
      );

      await provider.sellCards({
        account: ACCOUNT,
        cards: [
          cardForSale,
          { ...cardForSale, mint: OTHER_MINT, nftStandard: 'core' },
        ],
      });

      expect(api.getBuybackAvailability.mock.calls).toStrictEqual([
        [{ mint: OTHER_MINT }],
      ]);
      expect(handleRequest).toHaveBeenCalledWith(
        buybackSnapContext('core', OTHER_MINT),
      );
      expect(getSale(provider, OTHER_MINT)?.status).toBe('completed');
    });

    it('stops at the first failed sale', async () => {
      const { provider, api } = setupHappySale();
      api.getBuybackAvailability.mockResolvedValueOnce({
        available: false,
      });

      await expect(
        provider.sellCards({
          account: ACCOUNT,
          cards: [cardForSale, { ...cardForSale, mint: OTHER_MINT }],
        }),
      ).rejects.toMatchObject({ code: 'BUYBACK_UNAVAILABLE' });

      expect(api.getBuybackAvailability).toHaveBeenCalledTimes(1);
      expect(api.createBuyback).not.toHaveBeenCalled();
    });
  });

  describe('per-account state', () => {
    it('keeps purchases and buybacks of each account apart', async () => {
      const { provider, api, invalidateQueries } = setupHappySale();
      api.generatePack.mockResolvedValue({
        memo: MEMO,
        transaction: PURCHASE_TX,
      });

      await provider.generatePack({ account: ACCOUNT, pack: PACK });
      await provider.sellCard({
        ...saleRequest,
        account: OTHER_ACCOUNT,
      });

      expect(Object.keys(provider.state.operations)).toStrictEqual([
        ACCOUNT.address,
      ]);
      expect(Object.keys(provider.state.sales)).toStrictEqual([
        OTHER_ACCOUNT.address,
      ]);
      expect(invalidateQueries).toHaveBeenCalledWith([
        'PackPartnerDataService:getOwnedCards',
        'mainnet',
        OTHER_ACCOUNT.address,
      ]);
    });

    it('never completes or dismisses an operation of another account', async () => {
      const operation = buildOperation({ status: 'expired' });
      const { provider } = setupPurchases(operation);

      await expect(
        provider.completePack({ account: OTHER_ACCOUNT, memo: MEMO }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      provider.dismissOperation({
        account: OTHER_ACCOUNT,
        memo: MEMO,
      });

      expect(getOperation(provider)).toStrictEqual(operation);
    });

    it('recovers only the journal of the given address', async () => {
      const state = stateFor({
        operations: [submittedOperation()],
        sales: [buildSale()],
      });
      const { provider, api } = setup({ state });

      await provider.recoverOperations(OTHER_ACCOUNT);

      expect(provider.state).toStrictEqual(state);
      expect(api.openPack).not.toHaveBeenCalled();
      expect(api.checkBuyback).not.toHaveBeenCalled();
    });
  });

  describe('clearState', () => {
    it('resets the journal', () => {
      const { provider } = setup({
        state: stateFor({
          operations: [buildOperation()],
          sales: [buildSale()],
        }),
      });

      provider.clearState();

      expect(provider.state).toStrictEqual(getDefaultPackPartnerState());
    });

    it('stops an in-flight purchase from writing to the reset wallet', async () => {
      const { provider, api, handleRequest } = setupHappyPurchase();
      const signing = createDeferredPromise<unknown>();
      handleRequest.mockReturnValueOnce(signing.promise);
      const run = provider.completePack(purchase);

      provider.clearState();
      signing.resolve({
        signedTransaction: SIGNED_PURCHASE_TX,
        signature: PURCHASE_SIGNATURE,
      });

      await expect(run).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(api.submitTransaction).not.toHaveBeenCalled();
      expect(provider.state).toStrictEqual(getDefaultPackPartnerState());
    });
  });

  describe('error reporting', () => {
    it('sends unexpected errors to Sentry', async () => {
      const { provider, api } = setup();
      api.generatePack.mockRejectedValue(new Error('boom'));

      await expect(
        provider.generatePack({ account: ACCOUNT, pack: PACK }),
      ).rejects.toMatchObject({
        code: 'UNKNOWN',
      });

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'UNKNOWN' }),
        expect.objectContaining({ tags: { feature: 'PackPartner' } }),
      );
    });

    it('keeps expected and retryable errors out of Sentry', async () => {
      const { provider, api } = setup();
      api.generatePack.mockRejectedValue(apiError('MACHINE_UNAVAILABLE', 500));

      await expect(
        provider.generatePack({ account: ACCOUNT, pack: PACK }),
      ).rejects.toMatchObject({ code: 'MACHINE_UNAVAILABLE' });

      expect(loggerErrorSpy).not.toHaveBeenCalled();
      expect(devLogSpy).toHaveBeenCalled();
    });

    it('keeps a refund confirmed by the pack status out of Sentry', async () => {
      const { provider, api } = setupPurchases(
        submittedOperation({ status: 'paid' }),
      );
      api.openPack.mockRejectedValue(apiError('NOT_FOUND', 400));
      api.getPackStatus.mockResolvedValue(
        packStatus({ isPaid: true, isRefunded: true }),
      );

      await expect(provider.completePack(purchase)).rejects.toMatchObject({
        code: 'PACK_FAILED',
      });

      expect(loggerErrorSpy).not.toHaveBeenCalled();
      expect(devLogSpy).toHaveBeenCalledWith(
        '[PackPartnerProvider]',
        'completePack',
        expect.objectContaining({ code: 'PACK_FAILED' }),
      );
    });

    it('keeps a failed purchase out of Sentry when it is completed again', async () => {
      const { provider } = setupPurchases(
        buildOperation({ status: 'failed', transaction: undefined }),
      );

      await expect(provider.completePack(purchase)).rejects.toMatchObject({
        code: 'PACK_FAILED',
      });

      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('sends an unexpected purchase failure to Sentry once', async () => {
      const context = setupPurchases(buildOperation());
      context.handleRequest.mockRejectedValue(new Error('Snap crashed'));

      await expect(
        context.provider.completePack(purchase),
      ).rejects.toMatchObject({ code: 'SIGNING_REJECTED' });

      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'SIGNING_REJECTED' }),
        expect.objectContaining({
          context: {
            name: 'PackPartnerProvider',
            data: { method: 'completePack', code: 'SIGNING_REJECTED' },
          },
        }),
      );
    });

    it('reports a refused submission once while retaining the operation', async () => {
      const { provider, api } = setupHappyPurchase();
      const refusal = submissionRefusal('SUBMIT_FAILED', 400);
      api.submitTransaction.mockRejectedValue(refusal);
      api.getPackStatus.mockResolvedValue(packStatus());

      await expect(provider.completePack(purchase)).rejects.toMatchObject({
        code: 'SUBMIT_FAILED',
      });

      expect(loggerErrorSpy.mock.calls).toStrictEqual([
        [
          refusal,
          expect.objectContaining({ tags: { feature: 'PackPartner' } }),
        ],
      ]);
      expect(devLogSpy).not.toHaveBeenCalled();
    });

    it('reports a rate-limited submission to the dev log only', async () => {
      const { provider, api } = setupHappyPurchase();
      const refusal = submissionRefusal('RATE_LIMITED', 429);
      api.submitTransaction.mockRejectedValue(refusal);
      api.getPackStatus.mockResolvedValue(packStatus());

      await expect(provider.completePack(purchase)).rejects.toMatchObject({
        code: 'RATE_LIMITED',
      });

      expect(loggerErrorSpy).not.toHaveBeenCalled();
      expect(devLogSpy).toHaveBeenCalledWith(
        '[PackPartnerProvider]',
        'completePack',
        refusal,
      );
    });
  });
});
