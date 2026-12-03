import { act, waitFor } from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type { PackCatalogue } from '../../services/clients/CollectiblesApi.types';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import { createPack } from '../../testUtils/packPartnerFixtures';
import {
  renderHookWithQueryClient,
  type DataHookResult,
} from '../../testUtils/renderPackPartnerHook';
import { useAvailableCollectiblesPackTypes } from './useAvailableCollectiblesPackTypes';

jest.mock('../../../../../hooks/useNetworkTier');
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));

const network = jest.mocked(useNetworkTier);
const catalogue: PackCatalogue = {
  items: [
    {
      ...createPack(),
      packType: 'pack_partner:pokemon_50',
      categoryId: 'pokemon',
      category: 'Pokémon',
      openedCount: 70,
      volumeUsd: '3500',
      pulledSinceLastEpic: 70,
      epicDelta: -30,
      epicRatio: 0.7,
    },
  ],
  categories: [{ id: 'pokemon', name: 'Pokémon', sortOrder: 1 }],
  from: '2026-11-24T00:00:00.000Z',
  to: '2026-12-01T00:00:00.000Z',
};
const read = jest.fn<Promise<PackCatalogue>, unknown[]>();
const setup = (
  enabled = true,
): DataHookResult<ReturnType<typeof useAvailableCollectiblesPackTypes>> =>
  renderHookWithQueryClient(
    () => useAvailableCollectiblesPackTypes({ sort: 'price' }, { enabled }),
    {
      queryClient: createUIQueryClient(
        ['CollectiblesApiDataService'],
        { call: read, subscribe: jest.fn(), unsubscribe: jest.fn() },
        { defaultOptions: { queries: { retry: false, gcTime: Infinity } } },
      ),
    },
  );

describe('useAvailableCollectiblesPackTypes', () => {
  beforeEach(() => {
    read.mockReset().mockResolvedValue(catalogue);
    network.mockReturnValue(null);
  });

  it('forwards catalogue options while the network tier is still unknown', async () => {
    const { result } = setup();

    await waitFor(() => expect(result.current.packs).toEqual(catalogue.items));

    expect(read).toHaveBeenCalledWith(
      'CollectiblesApiDataService:getPackTypes',
      collectiblesQueryScope(),
      {
        sort: 'price',
      },
    );
    expect(result.current.categories).toEqual(catalogue.categories);
    expect(result.current.from).toBe(catalogue.from);
    expect(result.current.to).toBe(catalogue.to);
  });

  it('hides previous eligibility until a refresh completes', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.packs).toHaveLength(1));
    const pending = createDeferredPromise<PackCatalogue>();
    read.mockReturnValueOnce(pending.promise);
    let refresh: ReturnType<typeof result.current.refetch> | undefined;

    act(() => {
      refresh = result.current.refetch();
    });

    await waitFor(() => expect(result.current.isLoading).toBe(true));
    expect(result.current.packs).toEqual([]);
    await act(async () => {
      pending.resolve(catalogue);
      await refresh;
    });
    await waitFor(() => expect(result.current.packs).toEqual(catalogue.items));
  });

  it('hides a previous catalogue after a failed refresh', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.packs).toHaveLength(1));
    const error = new Error('Catalogue unavailable');
    read.mockRejectedValueOnce(error);

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => expect(result.current.error).toBe(error));
    expect(result.current.packs).toEqual([]);
  });

  it('hides cached eligibility when the device goes offline', async () => {
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.packs).toHaveLength(1));
    read.mockClear();
    network.mockReturnValue('NONE');

    rerender(undefined);
    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.packs).toEqual([]);
    expect(result.current.isOffline).toBe(true);
    expect(result.current.error?.message).toBe('Catalogue unavailable offline');
    expect(read).not.toHaveBeenCalled();
  });

  it('does not request the catalogue or surface an offline error when disabled', async () => {
    network.mockReturnValue('NONE');
    const { result } = setup(false);

    await act(async () => {
      await result.current.refetch();
    });

    expect(read).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });
});
