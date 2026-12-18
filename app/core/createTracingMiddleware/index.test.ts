import { JsonRpcEngine } from '@metamask/json-rpc-engine';
import type {
  JsonRpcParams,
  JsonRpcRequest,
  JsonRpcSuccess,
} from '@metamask/utils';
import type { Json } from '@metamask/type-utils';
import { default as createTracingMiddleware, MESSAGE_TYPE } from './index';
import { TraceContext, trace, TraceName } from '../../util/trace';
import type { Span } from '@sentry/core';

const REQUEST_MOCK = {
  jsonrpc: '2.0',
  id: 'testId',
  method: MESSAGE_TYPE.PERSONAL_SIGN,
} as JsonRpcRequest<JsonRpcParams>;
const NEXT_MOCK = jest.fn();

jest.mock('../../util/trace', () => ({
  ...jest.requireActual('../../util/trace'),
  trace: jest.fn(),
}));

describe('createTracingMiddleware', () => {
  let request: JsonRpcRequest<JsonRpcParams> & { traceContext?: TraceContext };
  beforeEach(() => {
    jest.clearAllMocks();
    request = { ...REQUEST_MOCK };
  });

  const handle = async (req: typeof request): Promise<Record<string, Json>> => {
    const engine = new JsonRpcEngine();
    engine.push(createTracingMiddleware());
    engine.push((downstreamReq, res, _next, end) => {
      NEXT_MOCK();
      res.result = downstreamReq;
      end();
    });
    const response = await engine.handle(req);
    return (response as JsonRpcSuccess<Record<string, Json>>).result;
  };

  it('adds trace context to request if method is send transaction', async () => {
    const mockTraceContext = { traceId: 'test-trace-id' } as unknown as Span;
    (trace as jest.Mock).mockResolvedValueOnce(mockTraceContext);

    const handledRequest = await handle(request);

    expect(trace).toHaveBeenCalledWith({
      name: TraceName.Signature,
      id: 'testId',
    });

    expect(handledRequest.traceContext).toBe(mockTraceContext);
  });

  it('does not add trace context to request if method not supported', async () => {
    request.method = 'unsupportedMethod';

    const handledRequest = await handle(request);

    expect(handledRequest.traceContext).toBeUndefined();
  });

  it('calls next', async () => {
    await handle(request);

    expect(NEXT_MOCK).toHaveBeenCalledTimes(1);
  });
});
