import {
  focusManager,
  onlineManager,
  type UseQueryResult,
} from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import {
  renderHookWithQueryClient,
  createTestState,
} from '../../testUtils/renderPackPartnerHook';
import { useCollectiblesPacks } from './useCollectiblesPacks';
import { usePackType } from './usePackType';
import { usePackTypes } from './usePackTypes';

jest.mock('../../../../../hooks/useNetworkTier');
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));

const read = jest.fn<Promise<unknown>, unknown[]>();

function setup<Result>(useRead: () => Result, isUnlocked = true) {
  return renderHookWithQueryClient(useRead, {
    state: createTestState({ isUnlocked }),
    queryClient: createUIQueryClient(
      ['CollectiblesApiDataService'],
      { call: read, subscribe: jest.fn(), unsubscribe: jest.fn() },
      { defaultOptions: { queries: { retry: false, gcTime: Infinity } } },
    ),
  });
}

beforeEach(() => {
  read.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  jest.mocked(useNetworkTier).mockReturnValue(null);
});

it('forwards every public packs filter', async () => {
  const request = {
    sort: 'openedAt',
    order: 'asc',
    cursor: 'older',
    limit: 7,
    packType: 'pack_partner:pokemon_25',
    text: 'Pika',
    category: 'pokemon',
    rarity: 'epic',
    from: '2026-11-01T00:00:00Z',
    to: '2026-11-08T00:00:00Z',
  } as const;

  const { result } = setup(() => useCollectiblesPacks(request));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPacks',
    COLLECTIBLES_API_SCOPE,
    request,
  );
});

it('does not request a disabled read', () => {
  setup(() =>
    useCollectiblesPacks({ sort: 'insuredValue' }, { enabled: false }),
  );

  expect(read).not.toHaveBeenCalled();
});

it('reads one pack type by its identifier', async () => {
  const { result } = setup(() => usePackType('pack_partner:onepiece_50'));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPackType',
    COLLECTIBLES_API_SCOPE,
    { packType: 'pack_partner:onepiece_50' },
  );
});

it('requests the unfiltered catalogue when no options are supplied', async () => {
  const { result } = setup(() => usePackTypes());

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPackTypes',
    COLLECTIBLES_API_SCOPE,
    {},
  );
});

it('shows the cached catalogue when the screen mounts again', async () => {
  const first = setup(() => usePackTypes());
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
  first.unmount();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  const { result } = renderHookWithQueryClient(() => usePackTypes(), {
    queryClient: first.queryClient,
  });

  expect(result.current.data).toEqual({ items: [], nextCursor: null });
});

it('does not read while offline', () => {
  jest.mocked(useNetworkTier).mockReturnValue('NONE');

  setup(() => usePackTypes());

  expect(read).not.toHaveBeenCalled();
});

describe.each([
  { name: 'usePackTypes', useRead: () => usePackTypes() },
  {
    name: 'usePackType',
    useRead: () => usePackType('pack_partner:pokemon_25'),
  },
  { name: 'useCollectiblesPacks', useRead: () => useCollectiblesPacks({}) },
])('$name authenticated lifecycle', ({ useRead }) => {
  it('waits for unlock before requesting data', async () => {
    const { result, store } = setup<UseQueryResult<unknown>>(useRead, false);
    const keyring = store.getState().engine.backgroundState.KeyringController;
    const harness = createEngineStateHarness(store, 'KeyringController');
    try {
      expect(read).not.toHaveBeenCalled();
      expect(result.current.fetchStatus).toBe('idle');

      act(() => harness.publish({ ...keyring, isUnlocked: true }));

      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(read).toHaveBeenCalledTimes(1);
    } finally {
      harness.cleanup();
    }
  });

  it('ignores focus and reconnect before React commits the locked tree', async () => {
    const { result, unmount } = setup<UseQueryResult<unknown>>(useRead);
    const wasFocused = focusManager.isFocused();
    const wasOnline = onlineManager.isOnline();
    try {
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      read.mockClear();

      await act(async () => {
        focusManager.setFocused(false);
        onlineManager.setOnline(false);
        focusManager.setFocused(true);
        onlineManager.setOnline(true);
      });

      expect(read).not.toHaveBeenCalled();
    } finally {
      unmount();
      focusManager.setFocused(wasFocused);
      onlineManager.setOnline(wasOnline);
    }
  });
});
