import { Hex } from '@metamask/byte-utils';
import { merge } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import {
  accountMock,
  otherControllersMock,
  tokenAddress1Mock,
  tokenAddress2Mock,
} from '../../__mocks__/controllers/other-controllers-mock';
import {
  simpleSendTransactionControllerMock,
  transactionIdMock,
} from '../../__mocks__/controllers/transaction-controller-mock';
import { useTokenDecimals } from './useTokenDecimals';

const CHAIN_ID_MOCK = '0x1' as Hex;
const ARBITRUM_CHAIN_ID_MOCK = '0xa4b1' as Hex;
const UNLISTED_TOKEN_ADDRESS_MOCK =
  '0x1111222233334444555566667777888899990000' as Hex;

function setup({
  chainId = CHAIN_ID_MOCK,
  stateOverrides,
  tokenAddress,
}: {
  chainId?: Hex;
  stateOverrides?: Record<string, unknown>;
  tokenAddress?: string;
} = {}) {
  return renderHookWithProvider(() => useTokenDecimals(tokenAddress, chainId), {
    state: merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      otherControllersMock,
      stateOverrides,
    ),
  });
}

describe('useTokenDecimals', () => {
  it('returns undefined when tokenAddress or chainId is missing', () => {
    const { result: missingAddress } = setup({
      tokenAddress: undefined,
    });
    const { result: missingChain } = renderHookWithProvider(
      () => useTokenDecimals(tokenAddress1Mock, undefined),
      {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      },
    );

    expect(missingAddress.current).toBeUndefined();
    expect(missingChain.current).toBeUndefined();
  });

  it('resolves decimals from TransactionPayController required tokens first', () => {
    const { result } = setup({
      chainId: ARBITRUM_CHAIN_ID_MOCK,
      stateOverrides: {
        engine: {
          backgroundState: {
            TransactionPayController: {
              transactionData: {
                [transactionIdMock]: {
                  isLoading: false,
                  tokens: [
                    {
                      address: tokenAddress2Mock,
                      chainId: CHAIN_ID_MOCK,
                      decimals: 18,
                    },
                    {
                      address: UNLISTED_TOKEN_ADDRESS_MOCK.toUpperCase(),
                      chainId: ARBITRUM_CHAIN_ID_MOCK,
                      decimals: 6,
                    },
                  ],
                },
              },
            },
          },
        },
      },
      tokenAddress: UNLISTED_TOKEN_ADDRESS_MOCK,
    });

    expect(result.current).toBe(6);
  });

  it('resolves decimals from AssetsController metadata when absent from required tokens and TokensController', () => {
    const { result } = setup({
      chainId: ARBITRUM_CHAIN_ID_MOCK,
      stateOverrides: {
        engine: {
          backgroundState: {
            AssetsController: {
              assetsInfo: {
                [`eip155:42161/erc20:${UNLISTED_TOKEN_ADDRESS_MOCK}`]: {
                  decimals: 6,
                  name: 'USD Coin',
                  symbol: 'USDC',
                  type: 'erc20',
                },
              },
            },
          },
        },
      },
      tokenAddress: UNLISTED_TOKEN_ADDRESS_MOCK,
    });

    expect(result.current).toBe(6);
  });

  it('resolves decimals from TokensController state when absent from required tokens and erc20 metadata lookup', () => {
    const assetId = `eip155:1/erc20:${UNLISTED_TOKEN_ADDRESS_MOCK}`;
    const { result } = setup({
      stateOverrides: {
        engine: {
          backgroundState: {
            AssetsController: {
              assetsInfo: {
                [assetId]: {
                  decimals: 8,
                  name: 'Custom Token',
                  symbol: 'CTK',
                },
              },
              customAssets: {
                [accountMock]: [assetId],
              },
            },
          },
        },
      },
      tokenAddress: UNLISTED_TOKEN_ADDRESS_MOCK,
    });

    expect(result.current).toBe(8);
  });

  it('resolves zero decimals without falling through', () => {
    const { result } = setup({
      stateOverrides: {
        engine: {
          backgroundState: {
            TransactionPayController: {
              transactionData: {
                [transactionIdMock]: {
                  isLoading: false,
                  tokens: [
                    {
                      address: tokenAddress1Mock,
                      chainId: CHAIN_ID_MOCK,
                      decimals: 0,
                    },
                  ],
                },
              },
            },
          },
        },
      },
      tokenAddress: tokenAddress1Mock,
    });

    expect(result.current).toBe(0);
  });

  it('returns undefined when decimals are absent from all sources', () => {
    const { result } = setup({
      tokenAddress: UNLISTED_TOKEN_ADDRESS_MOCK,
    });

    expect(result.current).toBeUndefined();
  });
});
