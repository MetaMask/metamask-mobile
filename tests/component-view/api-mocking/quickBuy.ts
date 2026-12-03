/**
 * Quick Buy HTTP mocks for component view tests.
 * Intercepts Token API v3 asset metadata used by useQuickBuySetup / useAssetMetadata.
 *
 * Quote fetching is Engine.context.BridgeController.fetchQuotes (allowed Engine
 * mock) — wire that in the test/renderer, not via jest.mock of quote hooks.
 */

// eslint-disable-next-line import-x/no-extraneous-dependencies
import nock from 'nock';
import {
  FeatureId,
  RequestStatus,
  formatAddressToAssetId,
  formatChainIdToCaip,
  getNativeAssetForChainId,
} from '@metamask/bridge-controller';
import Engine from '../../../app/core/Engine';
import ReactQueryService from '../../../app/core/ReactQueryService';
import { QUOTE_TOKENS_QUERY_KEY } from '../../../app/components/Views/SocialLeaderboard/PostTradeShareBottomSheet/quoteTokens';
import { updateBgState } from '../../../app/core/redux/slices/engine';
import { disableNetConnect, teardownNock } from './nockHelpers';
import { installDefaultApiMocks } from './defaults';
import {
  USDC_DEST,
  USDT_DEST,
} from '../../../app/components/UI/Bridge/_mocks_/bridgeViewTestConstants';
import { BRIDGE_API_BASE_URL } from '../../../app/constants/bridge';

const TOKEN_API_ORIGIN = 'https://tokens.api.cx.metamask.io';
const STATIC_ORIGIN = 'https://static.cx.metamask.io';

/**
 * Bridge `/getTokens/popular` payload for the embedded asset picker. Includes
 * USDT (not held by the fixtures) so Receive can prove it lists unheld assets,
 * and USDC so it can prove the token being sold is excluded.
 */
const mockQuickBuyPopularTokens = [
  {
    assetId: `eip155:1/erc20:${USDT_DEST.address.toLowerCase()}`,
    symbol: USDT_DEST.symbol,
    name: USDT_DEST.name,
    decimals: USDT_DEST.decimals,
    iconUrl: '',
  },
  {
    assetId: `eip155:1/erc20:${USDC_DEST.address.toLowerCase()}`,
    symbol: USDC_DEST.symbol,
    name: USDC_DEST.name,
    decimals: USDC_DEST.decimals,
    iconUrl: '',
  },
];

export const QUICK_BUY_USDC_ASSET_ID = `eip155:1/erc20:${USDC_DEST.address.toLowerCase()}`;

export const mockQuickBuyUsdcMetadata = {
  assetId: QUICK_BUY_USDC_ASSET_ID,
  symbol: USDC_DEST.symbol,
  name: USDC_DEST.name,
  decimals: USDC_DEST.decimals,
  address: USDC_DEST.address,
};

const QUICK_BUY_ETH_ASSET = {
  address: '0x0000000000000000000000000000000000000000',
  chainId: 1,
  assetId: 'eip155:1/slip44:60',
  symbol: 'ETH',
  decimals: 18,
  name: 'Ethereum',
};

/** 0.001 ETH. At the deterministic $2000/ETH rate this is a $2 network fee. */
export const QUICK_BUY_QUOTE_TX_FEE_AMOUNT = '1000000000000000';

/**
 * Fiat total shown after selecting the $10 buy pill with this fixture
 * ($10 entered + $2 network fee from {@link QUICK_BUY_QUOTE_TX_FEE_AMOUNT}).
 */
export const QUICK_BUY_QUOTE_TOTAL_FOR_10_USD = '$12.00';

export function setupQuickBuyApiMock(
  additionalAssets: (typeof mockQuickBuyUsdcMetadata)[] = [],
): void {
  disableNetConnect();

  nock(TOKEN_API_ORIGIN)
    .persist()
    .get('/v3/assets')
    .query(true)
    .reply(200, [mockQuickBuyUsdcMetadata, ...additionalAssets]);

  nock(STATIC_ORIGIN).persist().get(/.*/).reply(200, '');

  // The picker aborts in-flight popular requests when its inputs settle; nock
  // throws when replying to an aborted request, so stub this endpoint at the
  // fetch layer (same approach as BridgeView.view.test) and pass the rest on.
  const originalFetch = globalThis.fetch;
  jest.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const urlStr = typeof url === 'string' ? url : (url as URL).toString();
    if (urlStr === `${BRIDGE_API_BASE_URL}/getTokens/popular`) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockQuickBuyPopularTokens),
      } as Response);
    }
    return originalFetch(url, init);
  });

  installDefaultApiMocks();
}

type MessengerCall = typeof Engine.controllerMessenger.call;
let baseMessengerCall: MessengerCall | undefined;

/**
 * Serves `SocialService:fetchQuoteTokens` from the CV Engine messenger mock.
 * Tokens on the list are never posted to Social, so Quick Buy hides the post
 * minimum hint for them.
 *
 * @param stablecoins - Quote-token stablecoin asset ids.
 */
export function mockQuickBuyQuoteTokens(stablecoins: string[] = []): void {
  const quoteTokens = { natives: ['eip155:1/slip44:60'], stablecoins };
  // isUnsupportedPostTradeAsset reads the app query client, not the CV one.
  ReactQueryService.queryClient.setQueryData(
    QUOTE_TOKENS_QUERY_KEY,
    quoteTokens,
  );
  const call = jest.mocked(Engine.controllerMessenger.call);
  baseMessengerCall ??= call.getMockImplementation() as MessengerCall;
  const fallback = baseMessengerCall;
  call.mockImplementation(((action: string, ...args: unknown[]) =>
    action === 'SocialService:fetchQuoteTokens'
      ? Promise.resolve(quoteTokens)
      : Reflect.apply(fallback, Engine.controllerMessenger, [
          action,
          ...args,
        ])) as MessengerCall);
}

export function clearQuickBuyApiMocks(): void {
  if (baseMessengerCall) {
    jest
      .mocked(Engine.controllerMessenger.call)
      .mockImplementation(baseMessengerCall);
    baseMessengerCall = undefined;
  }
  ReactQueryService.queryClient.removeQueries({
    queryKey: QUOTE_TOKENS_QUERY_KEY,
  });
  jest.mocked(globalThis.fetch).mockRestore?.();
  teardownNock();
}

/**
 * SwapQuotesProvider talks to Redux via updateBridgeQuoteRequestParams.
 * CV Engine mocks that as a no-op, so push fetchQuotes results into
 * Engine.state + UPDATE_BG_STATE the way production polling would.
 */
const priceImpactAmountFromRaw = (raw: {
  quote?: { priceData?: { priceImpact?: unknown } };
}): string | undefined => {
  const rawImpact = raw.quote?.priceData?.priceImpact;
  if (typeof rawImpact === 'string') {
    return rawImpact;
  }
  if (
    rawImpact &&
    typeof rawImpact === 'object' &&
    'amount' in rawImpact &&
    rawImpact.amount != null
  ) {
    return String(rawImpact.amount);
  }
  return undefined;
};

/** Same v2 quote shape as withBridgeRecommendedQuoteEvmSimple, request-matched. */
const toQuickBuyReduxQuote = (
  params: { srcTokenAmount?: string; destTokenAddress?: string },
  raw: {
    quote?: {
      destAsset?: { address?: string; decimals?: number; symbol?: string };
      destTokenAmount?: string;
      minDestTokenAmount?: string;
      priceData?: { priceImpact?: unknown };
      gasIncluded?: boolean;
      feeData?: {
        metabridge?: {
          quoteBpsFee?: number;
          baseBpsFee?: number;
          discountType?: string;
        };
        txFee?: {
          amount?: string;
          maxFeePerGas?: string;
          maxPriorityFeePerGas?: string;
          asset?: {
            address?: string;
            symbol?: string;
            decimals?: number;
            name?: string;
            assetId?: string;
          };
        };
      };
    };
  },
) => {
  const srcTokenAddress = '0x0000000000000000000000000000000000000000';
  const destTokenAddress =
    params.destTokenAddress ??
    raw.quote?.destAsset?.address ??
    USDC_DEST.address;
  const destDecimals = raw.quote?.destAsset?.decimals ?? USDC_DEST.decimals;
  const destSymbol = raw.quote?.destAsset?.symbol ?? USDC_DEST.symbol;
  const priceImpactAmount = priceImpactAmountFromRaw(raw);
  const gasIncluded = Boolean(raw.quote?.gasIncluded);
  const metabridgeFee = raw.quote?.feeData?.metabridge;
  const txFee = raw.quote?.feeData?.txFee;
  const ethAssetId = formatAddressToAssetId(srcTokenAddress, 1);

  return {
    namespace: 'eip155',
    chainId: formatChainIdToCaip(1),
    quote: {
      aggregator: 'quick-buy-quote-1',
      protocols: ['quick-buy-quote-1'],
      steps: [],
      requestId: 'quick-buy-quote-1',
      src: {
        asset: {
          address: srcTokenAddress,
          decimals: 18,
          symbol: 'ETH',
          assetId: formatAddressToAssetId(srcTokenAddress, 1),
          name: 'Ether',
        },
        amount: String(params.srcTokenAmount ?? '0'),
      },
      dest: {
        asset: {
          address: destTokenAddress,
          decimals: destDecimals,
          symbol: destSymbol,
          name: destSymbol,
          assetId: formatAddressToAssetId(destTokenAddress, 1),
        },
        amount: raw.quote?.destTokenAmount ?? '10000000',
        minAmount: raw.quote?.minDestTokenAmount ?? '9900000',
      },
      feeData: {
        metabridge: [
          {
            amount: '0',
            asset: {
              address: srcTokenAddress,
              chainId: 1,
              decimals: 18,
              symbol: 'ETH',
              name: 'Ether',
              assetId: ethAssetId,
            },
            ...(metabridgeFee?.quoteBpsFee !== undefined
              ? { quoteBpsFee: metabridgeFee.quoteBpsFee }
              : {}),
            ...(metabridgeFee?.baseBpsFee !== undefined
              ? { baseBpsFee: metabridgeFee.baseBpsFee }
              : {}),
            ...(metabridgeFee?.discountType
              ? { discountType: metabridgeFee.discountType }
              : {}),
          },
        ],
        network: [
          {
            amount: QUICK_BUY_QUOTE_TX_FEE_AMOUNT,
            normalizedAmount: '0.001',
            valueInCurrency: '2',
            asset: getNativeAssetForChainId(1),
          },
        ],
        // Gasless fees are read from txFee, not network. Keep the same $2
        // enrichment the network row already uses so the label stays "$2".
        ...(gasIncluded
          ? {
              txFee: [
                {
                  amount: txFee?.amount ?? QUICK_BUY_QUOTE_TX_FEE_AMOUNT,
                  normalizedAmount: '0.001',
                  valueInCurrency: '2',
                  maxFeePerGas: txFee?.maxFeePerGas ?? '4667609171',
                  maxPriorityFeePerGas:
                    txFee?.maxPriorityFeePerGas ?? '1000000004',
                  asset: getNativeAssetForChainId(1),
                },
              ],
            }
          : {}),
      },
      gasIncluded,
      ...(priceImpactAmount
        ? { priceData: { priceImpact: { amount: priceImpactAmount } } }
        : {}),
    },
    estimatedProcessingTimeInSeconds: 30,
    trade: {
      chainId: 1,
      to: destTokenAddress,
      from: '0x0000000000000000000000000000000000000001',
      data: '0x0',
      value: '0x0',
      gasLimit: 100,
    },
  };
};

export const wireQuickBuySwapQuotePolling = (store: {
  dispatch: (action: unknown) => void;
  getState: () => {
    engine: { backgroundState: Record<string, unknown> };
  };
}) => {
  (
    Engine.context.BridgeController.updateBridgeQuoteRequestParams as jest.Mock
  ).mockImplementation(
    async (params: { srcTokenAmount?: string; destTokenAddress?: string }) => {
      const engineWithState = Engine as unknown as {
        state?: Record<string, unknown>;
      };

      const apply = (patch: Record<string, unknown>) => {
        const existing =
          (store.getState().engine.backgroundState.BridgeController as
            | Record<string, unknown>
            | undefined) ?? {};
        engineWithState.state = {
          ...(engineWithState.state ?? {}),
          BridgeController: {
            ...existing,
            ...patch,
          },
        };
        store.dispatch(updateBgState({ key: 'BridgeController' }));
      };

      try {
        const fetched = (await (
          Engine.context.BridgeController.fetchQuotes as jest.Mock
        )(params, FeatureId.QUICK_BUY_EXPLORE)) as {
          quote?: {
            destAsset?: {
              address?: string;
              decimals?: number;
              symbol?: string;
            };
            destTokenAmount?: string;
            minDestTokenAmount?: string;
            priceData?: { priceImpact?: unknown };
          };
        }[];
        const quotes = (fetched ?? []).map((raw) =>
          toQuickBuyReduxQuote(params, raw),
        );

        apply({
          quoteRequest: [params],
          quotes,
          recommendedQuote: quotes[0] ?? null,
          quotesLastFetched: Date.now(),
          quotesLoadingStatus: RequestStatus.FETCHED,
          quoteFetchError: null,
          quoteStreamComplete: { hasQuotes: quotes.length > 0 },
          quotesRefreshCount: 1,
          isInPolling: false,
        });
      } catch (error) {
        apply({
          quotes: [],
          recommendedQuote: null,
          quoteFetchError:
            error instanceof Error ? error.message : String(error),
          quotesLoadingStatus: RequestStatus.FETCHED,
          quoteStreamComplete: { hasQuotes: false },
        });
      }
    },
  );
};

/**
 * Pre-v2 quote shape returned by BridgeController.fetchQuotes. Echo
 * `srcTokenAmount` from the request so the CTA matching check passes.
 *
 * `network` / `relayer` / `txFee` are required for `networkFeeFiat` after
 * quote enrichment. Gas-included quotes read `txFee`; non-gasless quotes
 * read `network` + `relayer`. Without them the total stays a formatted zero.
 */
export function createQuickBuyFetchedQuote(
  srcTokenAmount: string,
  extras?: {
    priceImpactAmount?: string;
    destAddress?: string;
    gasIncluded?: boolean;
    metabridgeFee?: {
      quoteBpsFee: number;
      baseBpsFee: number;
      discountType: string;
    };
  },
) {
  // v1→v2 conversion sets `src.amount` to srcTokenAmount + src-token txFee.
  // Echo the post-fee routing amount so `src.amount` still equals the request
  // and the confirm CTA can enable.
  const requested = BigInt(srcTokenAmount || '0');
  const txFee = BigInt(QUICK_BUY_QUOTE_TX_FEE_AMOUNT);
  const postFeeSrcTokenAmount =
    requested > txFee ? (requested - txFee).toString() : srcTokenAmount;

  return {
    quote: {
      requestId: 'quick-buy-quote-1',
      bridgeId: 'quick-buy-quote-1',
      bridges: ['provider-1'],
      steps: [],
      srcAsset: QUICK_BUY_ETH_ASSET,
      destAsset:
        extras?.destAddress &&
        extras.destAddress.toLowerCase() !== USDC_DEST.address.toLowerCase()
          ? {
              ...QUICK_BUY_ETH_ASSET,
              address: extras.destAddress,
            }
          : {
              address: USDC_DEST.address,
              chainId: 1,
              assetId: QUICK_BUY_USDC_ASSET_ID,
              symbol: USDC_DEST.symbol,
              decimals: USDC_DEST.decimals,
              name: USDC_DEST.name,
            },
      feeData: {
        metabridge: {
          amount: '0',
          asset: QUICK_BUY_ETH_ASSET,
          ...extras?.metabridgeFee,
        },
        network: {
          amount: QUICK_BUY_QUOTE_TX_FEE_AMOUNT,
          asset: QUICK_BUY_ETH_ASSET,
        },
        relayer: {
          amount: '0',
          asset: QUICK_BUY_ETH_ASSET,
        },
        txFee: {
          amount: QUICK_BUY_QUOTE_TX_FEE_AMOUNT,
          asset: QUICK_BUY_ETH_ASSET,
          maxFeePerGas: '4667609171',
          maxPriorityFeePerGas: '1000000004',
        },
      },
      srcChainId: 1,
      destChainId: 1,
      srcTokenAmount: postFeeSrcTokenAmount,
      destTokenAmount: '10000000',
      minDestTokenAmount: '9900000',
      gasIncluded: extras?.gasIncluded ?? true,
      ...(extras?.priceImpactAmount
        ? {
            priceData: {
              priceImpact: { amount: extras.priceImpactAmount },
            },
          }
        : {}),
    },
    estimatedProcessingTimeInSeconds: 30,
    trade: {
      chainId: 1,
      value: '0x0',
      data: '0x0',
      from: '0x0000000000000000000000000000000000000001',
      to: USDC_DEST.address,
      gasLimit: 100,
    },
  };
}
