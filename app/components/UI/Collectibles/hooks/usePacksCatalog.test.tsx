import React, { type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  mockCatalogPacks,
  mockPackCategoryMapping,
} from '#app/components/UI/Collectibles/mocks/packsCatalog';
import { createPackPartnerError } from '#app/components/UI/Collectibles/providers/pack-partner/services/errors';
import type { PackPartnerPack } from '#app/components/UI/Collectibles/providers/pack-partner/types/packPartner';
import { usePacksCatalog } from '#app/components/UI/Collectibles/hooks/usePacksCatalog';

const mockFetchPacks = jest.fn();
const mockFetchMapping = jest.fn();
const mockMessengerCall = jest.fn();
const mockLoggerError = jest.fn();

jest.mock('#app/components/UI/Collectibles/mocks/packsCatalog', () => ({
  ...jest.requireActual('#app/components/UI/Collectibles/mocks/packsCatalog'),
  fetchMockCatalogPacks: () => mockFetchPacks(),
  fetchMockPackCategoryMapping: () => mockFetchMapping(),
}));

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: (...args: unknown[]) => mockMessengerCall(...args),
    },
  },
}));

jest.mock('#app/util/Logger', () => ({
  __esModule: true,
  default: { error: (...args: unknown[]) => mockLoggerError(...args) },
}));

const partnerPack: PackPartnerPack = {
  code: 'pokemon_50',
  name: 'Elite Pokémon Collectibles Pack',
  shortName: 'PKMN 50',
  price: 50,
  odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
  category: 'Pokemon',
  priceAmount: '50000000',
  instantBuybackPercent: 85,
  maxValue: 5000,
  menuOrder: 1,
};

function renderCatalog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return renderHook(() => usePacksCatalog(), { wrapper: Wrapper });
}

describe('usePacksCatalog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMessengerCall.mockRejectedValue(
      createPackPartnerError({ code: 'CONFIGURATION_ERROR' }),
    );
    mockFetchPacks.mockResolvedValue(mockCatalogPacks);
    mockFetchMapping.mockResolvedValue(mockPackCategoryMapping);
  });

  it('is pending until packs and mapping load, then lists them', async () => {
    const { result } = renderCatalog();

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(result.current.packs.length).toBeGreaterThan(0);
    expect(result.current.categories[0].id).toBe('pokemon');
  });

  it('lists Pack Partner packs when the service answers', async () => {
    mockMessengerCall.mockResolvedValue([partnerPack]);
    const { result } = renderCatalog();

    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(result.current.packs).toEqual([
      expect.objectContaining({
        code: 'pokemon_50',
        name: 'Elite Pokémon Collectibles Pack',
        priceUsd: 50,
        openedCount: 0,
      }),
    ]);
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'PackPartnerDataService:getPacks',
      expect.any(String),
    );
    expect(mockFetchPacks).not.toHaveBeenCalled();
  });

  it('falls back to mock packs without logging when Pack Partner is not configured', async () => {
    const { result } = renderCatalog();

    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(mockFetchPacks).toHaveBeenCalledTimes(1);
    expect(result.current.packs.length).toBeGreaterThan(0);
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it('falls back to mock packs and logs when Pack Partner fails', async () => {
    const error = createPackPartnerError({ code: 'NETWORK_ERROR' });
    mockMessengerCall.mockRejectedValue(error);
    const { result } = renderCatalog();

    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(mockFetchPacks).toHaveBeenCalledTimes(1);
    expect(result.current.packs.length).toBeGreaterThan(0);
    expect(mockLoggerError).toHaveBeenCalledWith(error, expect.any(String));
  });

  it('shows only "All" when the mapping fails to load', async () => {
    mockFetchMapping.mockRejectedValue(new Error('mapping unavailable'));
    const { result } = renderCatalog();

    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(result.current.categories).toEqual([]);
    expect(result.current.packs.length).toBeGreaterThan(0);
  });
});
