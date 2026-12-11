import { CaipAssetType } from '@metamask/utils';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { otherControllersMock } from '../../__mocks__/controllers/other-controllers-mock';
import { useAssetMetadata } from '../../../../UI/Bridge/hooks/useAssetMetadata';
import { selectSingleTokenByAddressAndChainId } from '../../../../../selectors/tokensController';
import { usePayAlternativeAssetLabel } from './usePayAlternativeAssetLabel';

jest.mock('../../../../../selectors/tokensController', () => ({
  ...jest.requireActual('../../../../../selectors/tokensController'),
  selectSingleTokenByAddressAndChainId: jest.fn(),
}));

jest.mock('../../../../UI/Bridge/hooks/useAssetMetadata', () => ({
  ...jest.requireActual('../../../../UI/Bridge/hooks/useAssetMetadata'),
  useAssetMetadata: jest.fn(),
}));

const TOKEN_ADDRESS_MOCK = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const ASSET_ID_MOCK = `eip155:1/erc20:${TOKEN_ADDRESS_MOCK}` as CaipAssetType;

function runHook(assetId: CaipAssetType | undefined) {
  return renderHookWithProvider(() => usePayAlternativeAssetLabel(assetId), {
    state: otherControllersMock,
  }).result;
}

describe('usePayAlternativeAssetLabel', () => {
  const useAssetMetadataMock = jest.mocked(useAssetMetadata);
  const selectSingleTokenByAddressAndChainIdMock = jest.mocked(
    selectSingleTokenByAddressAndChainId,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useAssetMetadataMock.mockReturnValue({
      assetMetadata: undefined,
      pending: false,
    });
  });

  it('returns empty label if asset ID is undefined', () => {
    const result = runHook(undefined);

    expect(result.current).toStrictEqual({
      chainName: undefined,
      symbol: undefined,
    });
    expect(useAssetMetadataMock).toHaveBeenCalledWith('', false, undefined);
  });

  it('returns symbol from tokens controller and network name', () => {
    selectSingleTokenByAddressAndChainIdMock.mockReturnValue({
      address: TOKEN_ADDRESS_MOCK,
      decimals: 6,
      symbol: 'USDC',
    });

    const result = runHook(ASSET_ID_MOCK);

    expect(result.current).toStrictEqual({
      chainName: 'Ethereum',
      symbol: 'USDC',
    });
    expect(selectSingleTokenByAddressAndChainIdMock).toHaveBeenCalledWith(
      expect.anything(),
      TOKEN_ADDRESS_MOCK,
      '0x1',
    );
    expect(useAssetMetadataMock).toHaveBeenCalledWith(
      ASSET_ID_MOCK,
      false,
      'eip155:1',
    );
  });

  it('returns fetched symbol if token not in tokens controller', () => {
    useAssetMetadataMock.mockReturnValue({
      assetMetadata: { symbol: 'USDT' } as ReturnType<
        typeof useAssetMetadata
      >['assetMetadata'],
      pending: false,
    });

    const result = runHook(ASSET_ID_MOCK);

    expect(result.current.symbol).toBe('USDT');
    expect(useAssetMetadataMock).toHaveBeenCalledWith(
      ASSET_ID_MOCK,
      true,
      'eip155:1',
    );
  });

  it('returns undefined chain name if network name is unknown', () => {
    const result = runHook(`eip155:999999/erc20:${TOKEN_ADDRESS_MOCK}`);

    expect(result.current.chainName).toBeUndefined();
  });

  it('returns undefined chain name for non-EVM assets', () => {
    const assetId =
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as CaipAssetType;

    const result = runHook(assetId);

    expect(result.current.chainName).toBeUndefined();
    expect(useAssetMetadataMock).toHaveBeenCalledWith(
      assetId,
      true,
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    );
  });
});
