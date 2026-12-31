import { renderHook, act } from '@testing-library/react-native';
import { useQuery } from '@tanstack/react-query';
import { toast } from '@metamask/design-system-react-native';

import { useCardFundingToast } from './useCardFundingToast';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import useMoneyVaultState from '../../../../Money/hooks/useMoneyVaultState';
import { MoneyVaultStatus } from '../../../../Money/utils/moneyVaultState';

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => ({
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  ToastSeverity: { Info: 'Info' },
}));

jest.mock('../../../../../../../locales/i18n', () => ({
  strings: (key: string): string => key,
}));

jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

jest.mock('../../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

jest.mock('../../../../Money/hooks/useMoneyVaultState', () => ({
  __esModule: true,
  default: jest.fn(),
  getVaultPositionsRefetchInterval: jest.fn(() => 30_000),
}));

const mockSyncCardFunding = jest.fn();
const mockGetCardFundingStatus = jest.fn();

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    CardController: {
      getCardFundingStatus: (...args: unknown[]): unknown =>
        mockGetCardFundingStatus(...args),
      syncCardFunding: (...args: unknown[]): unknown =>
        mockSyncCardFunding(...args),
    },
  },
}));

const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyVaultState = jest.mocked(useMoneyVaultState);

function funding(state: string, dataUpdatedAt = 1): void {
  mockUseQuery.mockReturnValue({
    data: { state, asset: 'pvmUSD' },
    dataUpdatedAt,
  } as never);
}

describe('useCardFundingToast', () => {
  const openLinkCardSheet = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
    mockUseMoneyVaultState.mockReturnValue({
      status: MoneyVaultStatus.Base,
    } as never);
    funding('in_sync');
  });

  it('keeps a toast up while the card is switching', () => {
    funding('switching');

    renderHook(() =>
      useCardFundingToast({
        enabled: true,
        isExodus: false,
        openLinkCardSheet,
      }),
    );

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ hasNoTimeout: true }),
    );
  });

  it('opens the link sheet once when the card needs the cardholder', () => {
    funding('needs_action');

    const { rerender } = renderHook(() =>
      useCardFundingToast({
        enabled: true,
        isExodus: false,
        openLinkCardSheet,
      }),
    );
    rerender({});

    expect(openLinkCardSheet).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it('asks the server to retry a failed switch and shows no error', () => {
    funding('failed', 1);
    const { rerender } = renderHook(() =>
      useCardFundingToast({
        enabled: true,
        isExodus: false,
        openLinkCardSheet,
      }),
    );

    act(() => {
      funding('failed', 2);
      rerender({});
    });
    act(() => {
      funding('failed', 3);
      rerender({});
    });
    act(() => {
      funding('failed', 4);
      rerender({});
    });

    expect(mockSyncCardFunding).toHaveBeenCalledTimes(3);
    expect(toast).not.toHaveBeenCalled();
  });

  it('shows the toast for an Exodus card while its vault move is running', () => {
    mockUseMoneyVaultState.mockReturnValue({
      status: MoneyVaultStatus.Upgrading,
    } as never);

    renderHook(() =>
      useCardFundingToast({
        enabled: true,
        isExodus: true,
        openLinkCardSheet,
      }),
    );

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ hasNoTimeout: true }),
    );
    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });
});
