import { waitFor } from '@testing-library/react-native';
import { renderHookWithRedux } from '#app/util/test/renderWithRedux';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import type { PackPartnerState } from '../state';
import type {
  PackPartnerBuybackOperation,
  PackPartnerPackOperation,
} from '../types/packPartner';
import {
  MOCK_ACCOUNT,
  createCard,
  createOperation,
} from '../../../testUtils/packPartnerFixtures';
import {
  useAttentionOperations,
  usePackPartnerOperation,
} from './usePackPartnerOperation';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CollectiblesController: {
        recoverOperations: jest.fn().mockResolvedValue(undefined),
      },
    },
  },
}));

interface JournalRoot {
  engine: {
    backgroundState: {
      CollectiblesController: { packPartner: PackPartnerState };
    };
  };
}

const journalReducer = (state: JournalRoot | undefined) =>
  state ?? {
    engine: {
      backgroundState: {
        CollectiblesController: {
          packPartner: { operations: {}, sales: {} },
        },
      },
    },
  };

/** Redux state with the operation journal of MOCK_ACCOUNT. */
const createJournalState = ({
  operations = [],
  sales = [],
}: {
  operations?: PackPartnerPackOperation[];
  sales?: PackPartnerBuybackOperation[];
}): JournalRoot => ({
  engine: {
    backgroundState: {
      CollectiblesController: {
        packPartner: {
          operations: {
            [MOCK_ACCOUNT.address]: Object.fromEntries(
              operations.map((operation) => [operation.memo, operation]),
            ),
          },
          sales: {
            [MOCK_ACCOUNT.address]: Object.fromEntries(
              sales.map((sale) => [sale.cardId, sale]),
            ),
          },
        },
      },
    },
  },
});

const CARD = createCard({ cardId: 'MintA', memoId: 'memo-opened' });
const OPENED = createOperation({
  memo: 'memo-opened',
  status: 'opened',
  cardId: 'MintA',
  result: CARD,
  createdAt: 1,
});
const PROCESSING = createOperation({
  memo: 'memo-processing',
  status: 'submitted',
  createdAt: 2,
});
const SALE: PackPartnerBuybackOperation = {
  cardId: 'MintA',
  memo: 'sale-memo',
  status: 'completed',
  amount: '42500000',
  submissionAttempted: true,
  signature: 'sale-signature',
  createdAt: 3,
  updatedAt: 4,
};

describe('usePackPartnerOperation', () => {
  it('returns the operation and its awarded card once opened', () => {
    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'memo-opened'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [OPENED] }),
      },
    );

    expect(result.current.operation).toStrictEqual(OPENED);
    expect(result.current.card).toStrictEqual(CARD);
  });

  it('shows the sale of the awarded card from the buyback journal', () => {
    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'memo-opened'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({
          operations: [OPENED],
          sales: [SALE],
        }),
      },
    );

    expect(result.current.card).toStrictEqual({
      ...CARD,
      sale: {
        status: 'completed',
        amount: '42500000',
        signature: 'sale-signature',
        updatedAt: 4,
      },
    });
    expect(result.current.operation?.result).toStrictEqual(CARD);
  });

  it('keeps the automatic Turbo sale of the awarded card', () => {
    const turboCard = createCard({
      cardId: 'MintA',
      buyback: { status: 'unavailable' },
      sale: {
        status: 'completed',
        automatic: true,
        amount: '42500000',
        updatedAt: 1,
      },
    });
    const turbo = createOperation({
      memo: 'memo-turbo',
      status: 'opened',
      cardId: 'MintA',
      result: turboCard,
    });

    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'memo-turbo'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [turbo] }),
      },
    );

    expect(result.current.card).toStrictEqual(turboCard);
  });

  it('returns no card before the pack is opened', () => {
    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'memo-processing'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({
          operations: [PROCESSING],
          sales: [SALE],
        }),
      },
    );

    expect(result.current.operation).toStrictEqual(PROCESSING);
    expect(result.current.card).toBeUndefined();
  });

  it('returns no card for an opened operation without a result', () => {
    const { result: _result, ...withoutResult } = OPENED;

    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'memo-opened'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [withoutResult] }),
      },
    );

    expect(result.current.operation).toStrictEqual(withoutResult);
    expect(result.current.card).toBeUndefined();
  });

  it('returns nothing for an unknown memo', () => {
    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(MOCK_ACCOUNT.address, 'unknown'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [PROCESSING] }),
      },
    );

    expect(result.current).toStrictEqual({
      operation: undefined,
      card: undefined,
    });
  });

  it('returns nothing without an address', () => {
    const { result } = renderHookWithRedux(
      () => usePackPartnerOperation(undefined, 'memo-opened'),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [OPENED] }),
      },
    );

    expect(result.current).toStrictEqual({
      operation: undefined,
      card: undefined,
    });
  });
});

describe('useAttentionOperations', () => {
  afterEach(() => jest.clearAllMocks());

  it('reports a recovery failure without logging the raw error', async () => {
    jest
      .mocked(Engine.context.CollectiblesController.recoverOperations)
      .mockRejectedValueOnce(
        new Error('Private API response containing wallet details'),
      );

    const { result } = renderHookWithRedux(
      () => useAttentionOperations(MOCK_ACCOUNT.address),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [PROCESSING] }),
      },
    );

    await waitFor(() =>
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'PackPartnerError',
          message: 'UNKNOWN',
          code: 'UNKNOWN',
        }),
        'Collectibles: session recovery failed',
      ),
    );
    expect(result.current).toStrictEqual([PROCESSING]);
  });

  it('returns the operations needing the user, newest first', () => {
    const { result } = renderHookWithRedux(
      () => useAttentionOperations(MOCK_ACCOUNT.address),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({
          operations: [OPENED, PROCESSING],
        }),
      },
    );

    expect(result.current.map((operation) => operation.memo)).toStrictEqual([
      'memo-processing',
      'memo-opened',
    ]);
  });

  it('returns an empty list without an address', () => {
    const { result } = renderHookWithRedux(
      () => useAttentionOperations(undefined),
      {
        reducer: journalReducer,
        preloadedState: createJournalState({ operations: [OPENED] }),
      },
    );

    expect(result.current).toStrictEqual([]);
  });
});
