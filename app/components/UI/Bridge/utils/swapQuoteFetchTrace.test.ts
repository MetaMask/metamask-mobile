import { v4 as uuidv4 } from 'uuid';
import { QuoteStreamCompleteReason } from '@metamask/bridge-controller';
import {
  annotateTraceByRequest,
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import {
  __resetLastStreamRequestForTests,
  swapQuoteFetchTrace,
} from './swapQuoteFetchTrace';
import type { BridgeToken } from '../types';
import ReduxService from '../../../../core/redux';

let mockRemoteFeatureFlags: Record<string, unknown> = {};

jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  trace: jest.fn(),
  endTrace: jest.fn(),
  annotateTraceByRequest: jest.fn(),
}));

let mockBridgeState: { quotes: unknown[]; quotesLastFetched: number | null };
let mockStoreListener: () => void;
const mockUnsubscribe = jest.fn();
jest.mock('../../../../core/redux', () => ({
  __esModule: true,
  default: {
    get store() {
      return {
        getState: () => ({
          engine: {
            backgroundState: {
              BridgeController: mockBridgeState,
              RemoteFeatureFlagController: {
                remoteFeatureFlags: mockRemoteFeatureFlags,
              },
            },
          },
        }),
        subscribe: (listener: () => void) => {
          mockStoreListener = listener;
          return mockUnsubscribe;
        },
      };
    },
  },
}));

jest.mock('uuid', () => ({
  v4: jest.fn(),
}));

const mockUuid = uuidv4 as jest.Mock<string>;
const mockTrace = trace as jest.MockedFunction<typeof trace>;
const mockEndTrace = endTrace as jest.MockedFunction<typeof endTrace>;

const sourceToken = { chainId: '0x1' } as unknown as BridgeToken;
const sameChainDestinationToken = { chainId: '0x1' } as unknown as BridgeToken;
const crossChainDestinationToken = {
  chainId: '0x89',
} as unknown as BridgeToken;

describe('swapQuoteFetchTrace', () => {
  beforeEach(() => {
    swapQuoteFetchTrace.endDeferred();
    swapQuoteFetchTrace.finish('cancelled');
    __resetLastStreamRequestForTests();
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(1000);
    mockUuid.mockReturnValue('quote-trace-id');
    mockBridgeState = { quotes: [], quotesLastFetched: null };
    mockRemoteFeatureFlags = {};
  });

  it('starts a quote trace with request correlation and route data', () => {
    const traceId = swapQuoteFetchTrace.start({
      srcChainId: sourceToken.chainId,
      destChainId: crossChainDestinationToken.chainId,
      srcTokenAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      destTokenAddress: '0x0000000000000000000000000000000000001010',
      isRefresh: true,
    });

    expect(traceId).toBe('quote-trace-id');
    expect(annotateTraceByRequest).toHaveBeenCalledWith(
      { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' },
      expect.objectContaining({
        src_token: 'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        dest_token: 'eip155:137/slip44:966',
        token_pair:
          'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48>eip155:137/slip44:966',
      }),
    );
    expect(mockTrace).toHaveBeenCalledWith({
      name: TraceName.SwapQuoteFetch,
      op: TraceOperation.BridgeDataFetch,
      id: 'quote-trace-id',
      data: {
        request_id: 'quote-trace-id',
        isRefresh: true,
        swap_type: 'crosschain',
        src_chain_id: 'eip155:1',
        dest_chain_id: 'eip155:137',
      },
      tags: {
        feature: 'swap',
      },
      startTime: expect.any(Number),
    });
  });

  it.each([
    [
      {
        swapsSWAPS5347AbtestImmediateFirstQuoteFetch: { name: 'treatment' },
        swapsSWAPS5348AbtestYieldAfterFirstQuote: { name: 'treatment' },
        swapsAbtestConnectionWarmup: { name: 'treatment' },
        swapsAbtestSelectAssetInputCache: { name: 'treatment' },
        swapsAbtestProgressiveFirstRender: { name: 'treatment' },
      },
      'treatment',
    ],
    [{}, 'control'],
  ])(
    'annotates the trace with the first quote A/B variants for flags %j',
    (flags, variant) => {
      mockRemoteFeatureFlags = flags;

      swapQuoteFetchTrace.start({ isRefresh: false });

      expect(annotateTraceByRequest).toHaveBeenCalledWith(
        { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' },
        {
          immediate_first_quote_fetch_variant: variant,
          yield_after_first_quote_variant: variant,
          connection_warmup_variant: variant,
          select_asset_input_cache_variant: variant,
          progressive_first_render_variant: variant,
          is_first_fetch: true,
        },
      );
    },
  );

  it('tags the time since the last quote stream and whether it was over 5 minutes ago', () => {
    const now = jest.spyOn(Date, 'now');
    const startAt = (time: number) => {
      now.mockReturnValue(time);
      swapQuoteFetchTrace.start({ isRefresh: false });
    };

    startAt(1000);
    swapQuoteFetchTrace.markStreamRequest();
    startAt(2000);
    startAt(1000 + 5 * 60 * 1000);
    startAt(1001 + 5 * 60 * 1000);

    const tags = jest
      .mocked(annotateTraceByRequest)
      .mock.calls.map(([, attributes]) => attributes)
      .filter((attributes) => 'is_first_fetch' in attributes)
      .map(({ is_first_fetch, ms_since_last_stream }) => [
        is_first_fetch,
        ms_since_last_stream,
      ]);
    expect(tags).toEqual([
      [true, undefined],
      [false, 1000],
      [false, 300000],
      [true, 300001],
    ]);
  });

  it('keeps variant tags when token asset IDs cannot be built', () => {
    swapQuoteFetchTrace.start({
      srcChainId: '0x99999',
      destChainId: '0x99999',
      srcTokenAddress: '0x0000000000000000000000000000000000000000',
      destTokenAddress: '0x0000000000000000000000000000000000000000',
      isRefresh: false,
    });

    expect(annotateTraceByRequest).toHaveBeenCalledWith(
      { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' },
      {
        immediate_first_quote_fetch_variant: 'control',
        yield_after_first_quote_variant: 'control',
        connection_warmup_variant: 'control',
        select_asset_input_cache_variant: 'control',
        progressive_first_render_variant: 'control',
        is_first_fetch: true,
      },
    );
  });

  it('ends the active quote trace with an explicit result', () => {
    swapQuoteFetchTrace.start({
      srcChainId: sourceToken.chainId,
      destChainId: sameChainDestinationToken.chainId,
      isRefresh: false,
    });

    swapQuoteFetchTrace.finish(
      'no_quotes',
      undefined,
      QuoteStreamCompleteReason.AMOUNT_TOO_LOW,
    );

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.SwapQuoteFetch,
      id: 'quote-trace-id',
      timestamp: expect.any(Number),
      data: { result: 'no_quotes', no_quote_reason: 'AMOUNT_TOO_LOW' },
    });
  });

  it('falls back to a generic reason for quote failures without a reason', () => {
    swapQuoteFetchTrace.start({
      srcChainId: sourceToken.chainId,
      destChainId: sameChainDestinationToken.chainId,
      isRefresh: false,
    });

    swapQuoteFetchTrace.finish('error');

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { result: 'error', no_quote_reason: 'generic_error' },
      }),
    );
  });

  it.each(['success', 'cancelled'] as const)(
    'does not attach a no-quote reason to %s traces',
    (result) => {
      swapQuoteFetchTrace.start({
        srcChainId: sourceToken.chainId,
        destChainId: sameChainDestinationToken.chainId,
        isRefresh: false,
      });

      swapQuoteFetchTrace.finish(
        result,
        undefined,
        QuoteStreamCompleteReason.RETRY,
      );

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({ data: { result } }),
      );
    },
  );

  it('records request sent and first quote in state from Redux, ignoring stale quotes', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    mockBridgeState = { quotes: [{}], quotesLastFetched: 500 };
    swapQuoteFetchTrace.start({ isRefresh: false });
    jest.mocked(annotateTraceByRequest).mockClear();
    const span = { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' };

    mockStoreListener();
    expect(annotateTraceByRequest).not.toHaveBeenCalled();
    mockBridgeState = { quotes: [], quotesLastFetched: 1200 };
    mockStoreListener();
    mockStoreListener();
    now.mockReturnValue(1900);
    mockBridgeState = { quotes: [{}], quotesLastFetched: 1200 };
    mockStoreListener();

    expect(annotateTraceByRequest).toHaveBeenCalledTimes(2);
    expect(annotateTraceByRequest).toHaveBeenCalledWith(span, {
      request_sent_ms: 200,
    });
    expect(annotateTraceByRequest).toHaveBeenCalledWith(span, {
      first_quote_in_state_ms: 900,
    });
    expect(mockUnsubscribe).toHaveBeenCalled();
    now.mockRestore();
  });

  it('marks the active trace relative to its start, skipping replaced or ended traces', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    swapQuoteFetchTrace.start({ isRefresh: false });
    now.mockReturnValue(1300);
    const traceId = swapQuoteFetchTrace.mark('stream_fetch_start_ms');
    mockUuid.mockReturnValue('next-trace-id');
    swapQuoteFetchTrace.start({ isRefresh: false });
    swapQuoteFetchTrace.mark('stream_first_quote_chunk_ms', traceId);
    swapQuoteFetchTrace.finish('success');
    swapQuoteFetchTrace.mark('stream_first_quote_chunk_ms');

    expect(traceId).toBe('quote-trace-id');
    expect(annotateTraceByRequest).toHaveBeenCalledTimes(3);
    expect(annotateTraceByRequest).toHaveBeenNthCalledWith(
      2,
      { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' },
      { stream_fetch_start_ms: 300 },
    );
    now.mockRestore();
  });

  it('holds a deferred finish at its own time until marks after it are recorded', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    swapQuoteFetchTrace.start({ isRefresh: false });
    swapQuoteFetchTrace.deferEnd();
    now.mockReturnValue(1200);
    swapQuoteFetchTrace.finish('success');
    now.mockReturnValue(1250);
    swapQuoteFetchTrace.finish('error');

    expect(mockEndTrace).not.toHaveBeenCalled();

    now.mockReturnValue(1300);
    swapQuoteFetchTrace.endDeferred('details_rendered_ms');

    expect(annotateTraceByRequest).toHaveBeenLastCalledWith(
      { name: TraceName.SwapQuoteFetch, id: 'quote-trace-id' },
      { details_rendered_ms: 300 },
    );
    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.SwapQuoteFetch,
      id: 'quote-trace-id',
      timestamp: 1200,
      data: { result: 'success' },
    });
    now.mockRestore();
  });

  it('ends a held finish when the next fetch starts', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    swapQuoteFetchTrace.start({ isRefresh: false });
    swapQuoteFetchTrace.deferEnd();
    now.mockReturnValue(1200);
    swapQuoteFetchTrace.finish('success');
    mockUuid.mockReturnValue('next-trace-id');
    now.mockReturnValue(2000);
    swapQuoteFetchTrace.start({ isRefresh: false });

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'quote-trace-id',
        timestamp: 1200,
        data: { result: 'success' },
      }),
    );
    now.mockRestore();
  });

  it('still traces when the Redux store is unavailable', () => {
    jest.spyOn(ReduxService, 'store', 'get').mockImplementation(() => {
      throw new Error('no store');
    });

    swapQuoteFetchTrace.start({ isRefresh: false });
    swapQuoteFetchTrace.finish('success');

    expect(mockTrace).toHaveBeenCalled();
    expect(annotateTraceByRequest).not.toHaveBeenCalled();
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({ data: { result: 'success' } }),
    );
    jest.restoreAllMocks();
  });
});
