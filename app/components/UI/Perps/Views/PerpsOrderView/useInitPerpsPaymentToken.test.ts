import { renderHook } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import { useIsMoneyAccountPaymentOverride } from '../../../../Views/confirmations/hooks/pay/useIsMoneyAccountPaymentOverride';
import { useTransactionPayToken } from '../../../../Views/confirmations/hooks/pay/useTransactionPayToken';
import { usePerpsPayWithToken } from '../../hooks/useIsPerpsBalanceSelected';
import { useDefaultPayWithTokenWhenNoPerpsBalance } from '../../hooks/useDefaultPayWithTokenWhenNoPerpsBalance';
import { usePerpsSelector } from '../../hooks/usePerpsSelector';
import { useInitPerpsPaymentToken } from './useInitPerpsPaymentToken';
import {
  buildPaymentTokenMock,
  evmAssetId,
  mockUseSelectorWithEvmAssetIdEncoder,
} from '../../../../Views/confirmations/__mocks__/pay-token.mock';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../../../../Views/confirmations/hooks/pay/useTransactionPayToken');
jest.mock(
  '../../../../Views/confirmations/hooks/pay/useIsMoneyAccountPaymentOverride',
);
jest.mock('../../hooks/useIsPerpsBalanceSelected', () => ({
  usePerpsPayWithToken: jest.fn(),
}));
jest.mock('../../hooks/useDefaultPayWithTokenWhenNoPerpsBalance');
jest.mock('../../hooks/usePerpsSelector');
jest.mock('../../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      setSelectedPaymentToken: jest.fn(),
    },
  },
}));

const mockSetPayToken = jest.fn();
const mockUseTransactionPayToken =
  useTransactionPayToken as jest.MockedFunction<typeof useTransactionPayToken>;
const mockUsePerpsPayWithToken = usePerpsPayWithToken as jest.MockedFunction<
  typeof usePerpsPayWithToken
>;
const mockUseDefaultPayToken =
  useDefaultPayWithTokenWhenNoPerpsBalance as jest.MockedFunction<
    typeof useDefaultPayWithTokenWhenNoPerpsBalance
  >;
const mockUsePerpsSelector = usePerpsSelector as jest.MockedFunction<
  typeof usePerpsSelector
>;
const mockUseIsMoneyAccountPaymentOverride = jest.mocked(
  useIsMoneyAccountPaymentOverride,
);
const mockSetSelectedPaymentToken = Engine.context.PerpsController
  ?.setSelectedPaymentToken as jest.Mock;

function setupDefaults({
  payToken = undefined,
  selectedPaymentToken = null,
  defaultPayToken = null,
  pendingConfig = undefined,
  isMoneyAccountSelected = false,
}: {
  payToken?: ReturnType<typeof useTransactionPayToken>['payToken'];
  selectedPaymentToken?: ReturnType<typeof usePerpsPayWithToken>;
  defaultPayToken?: ReturnType<typeof useDefaultPayWithTokenWhenNoPerpsBalance>;
  pendingConfig?:
    | {
        selectedPaymentToken?: {
          address: string;
          chainId: string;
          description?: string;
        };
      }
    | undefined;
  isMoneyAccountSelected?: boolean;
} = {}) {
  mockUseTransactionPayToken.mockReturnValue({
    payToken,
    setPayToken: mockSetPayToken,
  } as unknown as ReturnType<typeof useTransactionPayToken>);
  mockUsePerpsPayWithToken.mockReturnValue(selectedPaymentToken);
  mockUseDefaultPayToken.mockReturnValue(defaultPayToken);
  mockUsePerpsSelector.mockReturnValue(pendingConfig);
  mockUseIsMoneyAccountPaymentOverride.mockReturnValue(isMoneyAccountSelected);
}

describe('useInitPerpsPaymentToken', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelectorWithEvmAssetIdEncoder();
    setupDefaults();
  });

  it('clears selected payment token on unmount', () => {
    const { unmount } = renderHook(() => useInitPerpsPaymentToken('BTC'));

    mockSetSelectedPaymentToken.mockClear();

    unmount();

    expect(mockSetSelectedPaymentToken).toHaveBeenCalledWith(null);
  });

  describe('when disabled (venue-balance order)', () => {
    it('does not apply the default or pending token', () => {
      setupDefaults({
        defaultPayToken: { address: '0xusdc', chainId: '0xa4b1' },
        pendingConfig: {
          selectedPaymentToken: { address: '0xpending', chainId: '0xa4b1' },
        },
      });

      renderHook(() => useInitPerpsPaymentToken('BTC', { disabled: true }));

      expect(mockSetPayToken).not.toHaveBeenCalled();
      expect(mockSetSelectedPaymentToken).not.toHaveBeenCalled();
    });

    it('does not clear the selected payment token on unmount', () => {
      const { unmount } = renderHook(() =>
        useInitPerpsPaymentToken('BTC', { disabled: true }),
      );

      unmount();

      expect(mockSetSelectedPaymentToken).not.toHaveBeenCalled();
    });
  });

  it('sets default pay token when no pending config and no perps balance', () => {
    const defaultToken = {
      address: '0xusdc',
      chainId: '0xa4b1',
      description: 'USDC',
    };
    setupDefaults({ defaultPayToken: defaultToken });

    renderHook(() => useInitPerpsPaymentToken('BTC'));

    expect(mockSetPayToken).toHaveBeenCalledWith({
      assetId: evmAssetId('0xusdc', '0xa4b1'),
    });
    expect(mockSetSelectedPaymentToken).toHaveBeenCalledWith({
      description: 'USDC',
      address: '0xusdc',
      chainId: '0xa4b1',
    });
  });

  it('does not set default token when pending config has a selected payment token', () => {
    const defaultToken = {
      address: '0xusdc',
      chainId: '0xa4b1',
      description: 'USDC',
    };
    setupDefaults({
      defaultPayToken: defaultToken,
      pendingConfig: {
        selectedPaymentToken: {
          address: '0xdai',
          chainId: '0x1',
          description: 'DAI',
        },
      },
    });

    renderHook(() => useInitPerpsPaymentToken('BTC'));

    expect(mockSetPayToken).not.toHaveBeenCalledWith({
      address: '0xusdc',
      chainId: '0xa4b1',
    });
  });

  it('applies pending config payment token when it differs from current', () => {
    setupDefaults({
      payToken: undefined,
      selectedPaymentToken: null,
      pendingConfig: {
        selectedPaymentToken: {
          address: '0xdai',
          chainId: '0x1',
          description: 'DAI',
        },
      },
    });

    renderHook(() => useInitPerpsPaymentToken('BTC'));

    expect(mockSetPayToken).toHaveBeenCalledWith({
      assetId: evmAssetId('0xdai', '0x1'),
    });
    expect(mockSetSelectedPaymentToken).toHaveBeenCalledWith({
      description: 'DAI',
      address: '0xdai',
      chainId: '0x1',
    });
  });

  it('does not reapply pending config when already matching', () => {
    const pendingToken = {
      address: '0xdai',
      chainId: '0x1',
      description: 'DAI',
    };
    setupDefaults({
      payToken: buildPaymentTokenMock({
        address: '0xdai',
        chainId: '0x1',
      }) as unknown as ReturnType<typeof useTransactionPayToken>['payToken'],
      selectedPaymentToken: { address: '0xdai', chainId: '0x1' },
      pendingConfig: { selectedPaymentToken: pendingToken },
    });

    const { rerender } = renderHook(() => useInitPerpsPaymentToken('BTC'));

    mockSetPayToken.mockClear();
    mockSetSelectedPaymentToken.mockClear();

    rerender({});

    expect(mockSetPayToken).not.toHaveBeenCalled();
    expect(mockSetSelectedPaymentToken).not.toHaveBeenCalledWith(
      expect.objectContaining({ address: '0xdai' }),
    );
  });

  it('resets applied pending token ref when initialAsset changes', () => {
    const pendingToken = {
      address: '0xdai',
      chainId: '0x1',
      description: 'DAI',
    };
    setupDefaults({
      payToken: undefined,
      selectedPaymentToken: null,
      pendingConfig: { selectedPaymentToken: pendingToken },
    });

    const { rerender } = renderHook(
      ({ asset }: { asset: string }) => useInitPerpsPaymentToken(asset),
      { initialProps: { asset: 'BTC' } },
    );

    mockSetPayToken.mockClear();
    mockSetSelectedPaymentToken.mockClear();

    rerender({ asset: 'ETH' });

    expect(mockSetPayToken).toHaveBeenCalledWith({
      assetId: evmAssetId('0xdai', '0x1'),
    });
  });

  it('clears controller token when no pending config and no default token', () => {
    setupDefaults({
      defaultPayToken: null,
      pendingConfig: undefined,
    });

    renderHook(() => useInitPerpsPaymentToken('BTC'));

    expect(mockSetPayToken).not.toHaveBeenCalled();
  });

  it('does not set default token when default is null', () => {
    setupDefaults({ defaultPayToken: null });

    renderHook(() => useInitPerpsPaymentToken('BTC'));

    expect(mockSetPayToken).not.toHaveBeenCalled();
  });

  describe('when paying from the Money Account', () => {
    it('does not overwrite the money account pay token with the allowlist default', () => {
      setupDefaults({
        defaultPayToken: {
          address: '0xdai',
          chainId: '0x1',
          description: 'DAI',
        },
        isMoneyAccountSelected: true,
      });

      renderHook(() => useInitPerpsPaymentToken('BTC'));

      expect(mockSetPayToken).not.toHaveBeenCalled();
      expect(mockSetSelectedPaymentToken).not.toHaveBeenCalled();
    });

    it('does not re-apply the pending config token', () => {
      setupDefaults({
        pendingConfig: {
          selectedPaymentToken: {
            address: '0xusdc',
            chainId: '0xa4b1',
            description: 'USDC',
          },
        },
        isMoneyAccountSelected: true,
      });

      renderHook(() => useInitPerpsPaymentToken('BTC'));

      expect(mockSetPayToken).not.toHaveBeenCalled();
    });
  });
});
