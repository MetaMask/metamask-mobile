/**
 * Unit test: this hook only maps flags, balances, and APY onto a BridgeToken.
 * There is no screen for component-view, and it does not call a controller.
 */
import { FeatureId } from '@metamask/bridge-controller';
import { renderHook } from '@testing-library/react-native';
import BigNumber from 'bignumber.js';
import useMoneyAccountDepositAssetId from '../../Money/hooks/useMoneyAccountDepositAssetId';
import useMoneyVaultApy from '../../Money/hooks/useMoneyVaultApy';
import { selectIsMoneyAccountVisible } from '../../Money/selectors/visibility';
import {
  selectSwapFromMoneyEnabled,
  selectSwapToMoneyEnabled,
} from '../../../../selectors/bridge/featureFlags';
import { TokenSelectorType } from '../types';
import { useBridgeMoneyAccountBalance } from './useBridgeMoneyAccountBalance';
import { useBridgeMoneyToken } from './useBridgeMoneyToken';

jest.mock('react-redux', () => ({
  useSelector: (selector: (state?: unknown) => unknown) => selector(undefined),
}));

jest.mock('../../../../selectors/bridge/featureFlags', () => ({
  selectSwapFromMoneyEnabled: jest.fn(),
  selectSwapToMoneyEnabled: jest.fn(),
}));

jest.mock('../../Money/selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(),
}));

jest.mock('../../Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../Money/hooks/useMoneyAccountDepositAssetId', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('./useBridgeMoneyAccountBalance', () => ({
  useBridgeMoneyAccountBalance: jest.fn(),
}));

const mockSelectSwapFromMoneyEnabled = jest.mocked(selectSwapFromMoneyEnabled);
const mockSelectSwapToMoneyEnabled = jest.mocked(selectSwapToMoneyEnabled);
const mockSelectIsMoneyAccountVisible = jest.mocked(
  selectIsMoneyAccountVisible,
);
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);
const mockUseMoneyAccountDepositAssetId = jest.mocked(
  useMoneyAccountDepositAssetId,
);
const mockUseBridgeMoneyAccountBalance = jest.mocked(
  useBridgeMoneyAccountBalance,
);
const DEPOSIT_ASSET_ID =
  'eip155:143/erc20:0xacA92E438df0B2401fF60dA7E4337B687a2435DA';

const createBalance = (
  overrides: Partial<ReturnType<typeof useBridgeMoneyAccountBalance>> = {},
) =>
  ({
    withdrawableMusd: new BigNumber('4.5'),
    tokenTotal: new BigNumber('10.25'),
    withdrawableFiatFormatted: '$4.50',
    totalFiatFormatted: '$10.25',
    ...overrides,
  }) as ReturnType<typeof useBridgeMoneyAccountBalance>;

describe('useBridgeMoneyToken', () => {
  beforeEach(() => {
    mockSelectSwapFromMoneyEnabled.mockReturnValue(true);
    mockSelectSwapToMoneyEnabled.mockReturnValue(true);
    mockSelectIsMoneyAccountVisible.mockReturnValue(true);
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent: 6.2,
    } as ReturnType<typeof useMoneyVaultApy>);
    mockUseMoneyAccountDepositAssetId.mockReturnValue(DEPOSIT_ASSET_ID);
    mockUseBridgeMoneyAccountBalance.mockReturnValue(createBalance());
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('returns undefined for source when swap-from-money is disabled', () => {
    mockSelectSwapFromMoneyEnabled.mockReturnValue(false);

    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Source,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current).toBeUndefined();
  });

  it('returns undefined for dest when swap-to-money is disabled', () => {
    mockSelectSwapToMoneyEnabled.mockReturnValue(false);

    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Dest,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current).toBeUndefined();
  });

  it('returns undefined when the money account is hidden', () => {
    mockSelectIsMoneyAccountVisible.mockReturnValue(false);

    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Dest,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current).toBeUndefined();
  });

  it('returns undefined when the feature is not unified swap bridge', () => {
    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Source,
        featureId: FeatureId.LIMIT_ORDER,
      }),
    );

    expect(result.current).toBeUndefined();
  });

  it('uses the withdrawable balance for a source token', () => {
    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Source,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current).toEqual(
      expect.objectContaining({
        address: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
        chainId: '0x8f',
        symbol: 'MUSD',
        name: 'MetaMask Money',
        decimals: 6,
        isMoneyToken: true,
        apy: 6.2,
        balance: '4.5',
        balanceFiat: '$4.50',
      }),
    );
  });

  it('uses the total balance for a destination token', () => {
    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Dest,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current?.balance).toBe('10.25');
    expect(result.current?.balanceFiat).toBe('$10.25');
  });

  it('keeps a missing vault APY unset', () => {
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent: undefined,
    } as ReturnType<typeof useMoneyVaultApy>);

    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Dest,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current?.apy).toBeUndefined();
  });

  it('leaves the source balance unset when withdrawable mUSD is missing', () => {
    mockUseBridgeMoneyAccountBalance.mockReturnValue(
      createBalance({ withdrawableMusd: undefined }),
    );

    const { result } = renderHook(() =>
      useBridgeMoneyToken({
        type: TokenSelectorType.Source,
        featureId: FeatureId.UNIFIED_SWAP_BRIDGE,
      }),
    );

    expect(result.current?.balance).toBeUndefined();
  });
});
