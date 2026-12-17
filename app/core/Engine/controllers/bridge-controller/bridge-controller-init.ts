import {
  BridgeClientId,
  BridgeController,
  BridgeControllerMessenger,
} from '@metamask/bridge-controller';
import { fetch as expoFetch } from 'expo/fetch';

import {
  MessengerClientInitFunction,
  MessengerClientInitRequest,
} from '../../types';
import type { BridgeControllerInitMessenger } from '../../messengers/bridge-controller-messenger';
import { TransactionParams } from '@metamask/transaction-controller';
import { buildAndTrackEvent } from '../../utils/analytics';
import type { AnalyticsUnfilteredProperties } from '../../../../util/analytics/analytics.types';
import { ChainId, handleFetch } from '@metamask/controller-utils';
import { BRIDGE_API_BASE_URL } from '../../../../constants/bridge';
import { trace } from '../../../../util/trace';
import Logger from '../../../../util/Logger';
import ReduxService from '../../../redux';
import {
  FirstQuoteAbTestVariant,
  IMMEDIATE_FIRST_QUOTE_FETCH_AB_KEY,
  YIELD_AFTER_FIRST_QUOTE_AB_KEY,
  selectFirstQuoteAbTestVariant,
} from '../../../../components/UI/Bridge/utils/firstQuoteFlushAbTestConfig';
import { swapQuoteFetchTrace } from '../../../../components/UI/Bridge/utils/swapQuoteFetchTrace';
import packageJSON from '../../../../../package.json';
import { createEndpointMapFetch } from '@metamask/config-registry-controller/endpoint-map';
import { endpointMapService } from '../../../EndpointMap';
import { wrapSendWithEndpointMapRequestLog } from '../../../EndpointMap/requestDebugLog';

const { version: clientVersion } = packageJSON;

// expo/fetch is a separate transport from global.fetch, so it needs the
// endpoint map gate and host rewrite of its own.
const expoFetchWithEndpointMap = createEndpointMapFetch<
  string,
  RequestInit,
  Awaited<ReturnType<typeof expoFetch>>
>(
  endpointMapService,
  wrapSendWithEndpointMapRequestLog(
    endpointMapService,
    async (nextUrl, nextOptions) =>
      await expoFetch(nextUrl.toString(), nextOptions),
  ),
);

export const handleBridgeFetch = async (
  url: RequestInfo | URL,
  options: RequestInit = {},
) => {
  const urlString = url.toString();

  // Marks run on the JS thread, so on a busy device they include queueing delay.
  if (urlString.includes('/getQuoteStream')) {
    swapQuoteFetchTrace.markStreamRequest();
    const traceId = swapQuoteFetchTrace.mark('stream_fetch_start_ms');
    if (!traceId) {
      return expoFetchWithEndpointMap(urlString, options);
    }
    const response = await expoFetchWithEndpointMap(urlString, options);
    swapQuoteFetchTrace.mark('stream_headers_ms', traceId);
    const { body } = response;
    if (body) {
      const getReader = body.getReader.bind(body);
      body.getReader = (() => {
        const reader = getReader();
        const read = reader.read.bind(reader);
        const decoder = new TextDecoder();
        reader.read = async () => {
          const result = await read();
          if (
            !result.done &&
            decoder
              .decode(result.value, { stream: true })
              .includes('event: quote')
          ) {
            swapQuoteFetchTrace.mark('stream_first_quote_chunk_ms', traceId);
            reader.read = read;
          }
          return result;
        };
        return reader;
      }) as typeof body.getReader;
    }
    return response;
  }

  if (urlString.includes('Stream')) {
    return expoFetchWithEndpointMap(urlString, options);
  }

  if (urlString.includes('/obtainGaslessBatch')) {
    return fetch(urlString, options);
  }

  return handleFetch(url, options);
};

// Quote streams use expo/fetch, whose connection pool is separate from React
// Native fetch, so only a request through it warms the stream's connection.
export const warmUpBridgeConnection = (): void => {
  const url = `${BRIDGE_API_BASE_URL}/health`;
  expoFetch(url, endpointMapService.withCirruswayHeaders(url))
    .then(async (response) => response.text())
    .catch(() => undefined);
};

export const bridgeControllerInit: MessengerClientInitFunction<
  BridgeController,
  BridgeControllerMessenger,
  BridgeControllerInitMessenger
> = (request) => {
  const { controllerMessenger, initMessenger } = request;
  const { transactionController } = getControllers(request);

  try {
    /* bridge controller Initialization */
    const bridgeController = new BridgeController({
      messenger: controllerMessenger,
      clientId: BridgeClientId.MOBILE,
      clientVersion,
      // TODO: change getLayer1GasFee type to match transactionController.getLayer1GasFee
      getLayer1GasFee: async ({
        transactionParams,
        chainId,
      }: {
        transactionParams: TransactionParams;
        chainId: ChainId;
      }) =>
        transactionController.getLayer1GasFee({
          transactionParams,
          chainId,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        }) as any,
      fetchFn: handleBridgeFetch,
      config: {
        customBridgeApiBaseUrl: BRIDGE_API_BASE_URL,
      },
      trackMetaMetricsFn: (event, properties) => {
        buildAndTrackEvent(
          initMessenger,
          event,
          properties as AnalyticsUnfilteredProperties,
        );
      },
      traceFn: trace,
      // AssetsController is now the sole source of truth for asset rates
      // (the legacy TokenRatesController/CurrencyRateController have been
      // removed).
      getUseAssetsControllerForRates: () => true,
      getShouldFetchFirstQuoteImmediately: () =>
        selectFirstQuoteAbTestVariant(
          ReduxService.store.getState(),
          IMMEDIATE_FIRST_QUOTE_FETCH_AB_KEY,
        ) === FirstQuoteAbTestVariant.Treatment,
      getShouldYieldAfterFirstQuote: () =>
        selectFirstQuoteAbTestVariant(
          ReduxService.store.getState(),
          YIELD_AFTER_FIRST_QUOTE_AB_KEY,
        ) === FirstQuoteAbTestVariant.Treatment,
    });

    return { controller: bridgeController };
  } catch (error) {
    Logger.error(error as Error, 'Failed to initialize BridgeController');
    throw error;
  }
};

function getControllers(
  request: MessengerClientInitRequest<
    BridgeControllerMessenger,
    BridgeControllerInitMessenger
  >,
) {
  return {
    transactionController: request.getMessengerClient('TransactionController'),
  };
}
