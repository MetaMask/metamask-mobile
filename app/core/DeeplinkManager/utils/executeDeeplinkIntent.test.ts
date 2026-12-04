import Routes from '../../../constants/navigation/Routes';
import {
  executeDeeplinkIntent,
  executeStartupDeeplinkIntent,
} from './executeDeeplinkIntent';
import type { DeeplinkIntent } from '../types/DeeplinkIntent';
import { buildHomeNavResetState } from './resetToHomeNav';
import {
  endDeeplinkProcessedTrace,
  getDeeplinkProcessedTraceContext,
  resolveDeeplinkNavigatedTarget,
} from '../../Performance/DeeplinkPerformance';
import { trace, type TraceContext } from '../../../util/trace';

const mockNavigate = jest.fn();
const mockReset = jest.fn();

jest.mock('../../NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      navigate: (...args: unknown[]) => mockNavigate(...args),
      reset: (...args: unknown[]) => mockReset(...args),
    },
  },
}));

jest.mock('../../Performance/DeeplinkPerformance', () => ({
  endDeeplinkProcessedTrace: jest.fn(),
  getDeeplinkProcessedTraceContext: jest.fn(() => undefined),
  resolveDeeplinkNavigatedTarget: jest.fn(),
}));

jest.mock('../../../util/trace', () => ({
  trace: jest.fn((_request: unknown, callback: () => unknown) => callback()),
  TraceName: { DeeplinkIntentPrepare: 'Deeplink Intent Prepare' },
  TraceOperation: { DeeplinkPerformance: 'deeplink.performance' },
}));

const mockEndProcessed = jest.mocked(endDeeplinkProcessedTrace);
const mockGetProcessedContext = jest.mocked(getDeeplinkProcessedTraceContext);
const mockResolveNavigatedTarget = jest.mocked(resolveDeeplinkNavigatedTarget);
const mockTrace = jest.mocked(trace);

describe('executeDeeplinkIntent', () => {
  const createRewardsIntent = (
    prepare?: DeeplinkIntent['prepare'],
  ): DeeplinkIntent => ({
    target: {
      type: 'main-stack',
      routeName: Routes.REWARDS_VIEW,
    },
    prepare,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prepares then navigates to the target route', async () => {
    const prepare = jest.fn();

    await executeDeeplinkIntent(createRewardsIntent(prepare));

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_VIEW);
  });

  it('ends Processed after prepare and before navigate', async () => {
    const order: string[] = [];
    const prepare = jest.fn(async () => {
      order.push('prepare');
    });
    mockEndProcessed.mockImplementation(() => {
      order.push('end_processed');
    });
    mockNavigate.mockImplementation(() => {
      order.push('navigate');
    });

    await executeDeeplinkIntent(createRewardsIntent(prepare));

    expect(order).toEqual(['prepare', 'end_processed', 'navigate']);
    expect(mockEndProcessed).toHaveBeenCalledWith({
      seam: 'pre_navigate',
      targetRoute: Routes.REWARDS_VIEW,
    });
    expect(mockResolveNavigatedTarget).toHaveBeenCalledWith({
      targetRoute: Routes.REWARDS_VIEW,
    });
  });

  it('ends Processed after prepare and before the startup reset', async () => {
    const order: string[] = [];
    const prepare = jest.fn(async () => {
      order.push('prepare');
    });
    mockEndProcessed.mockImplementation(() => {
      order.push('end_processed');
    });
    mockReset.mockImplementation(() => {
      order.push('reset');
    });

    await executeStartupDeeplinkIntent(createRewardsIntent(prepare));

    expect(order).toEqual(['prepare', 'end_processed', 'reset']);
  });

  it('wraps prepare in a child span when a Processed span is open', async () => {
    const parentContext = { spanId: 'processed' } as unknown as TraceContext;
    mockGetProcessedContext.mockReturnValue(parentContext);
    const prepare = jest.fn();

    await executeDeeplinkIntent(createRewardsIntent(prepare));

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({ parentContext }),
      expect.any(Function),
    );
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('calls prepare directly when no Processed span is open', async () => {
    mockGetProcessedContext.mockReturnValue(undefined);
    const prepare = jest.fn();

    await executeDeeplinkIntent(createRewardsIntent(prepare));

    expect(mockTrace).not.toHaveBeenCalled();
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('resets a rewards link above the tabs with Wallet underneath', async () => {
    const prepare = jest.fn();

    await expect(
      executeStartupDeeplinkIntent(createRewardsIntent(prepare)),
    ).resolves.toBe(true);

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 0,
              routes: [{ name: Routes.WALLET.HOME }],
            },
          },
          { name: Routes.REWARDS_VIEW },
        ],
      }),
    );
  });

  it('navigates to a main-stack target with nested params (warm)', async () => {
    const params = {
      screen: Routes.PERPS.PERPS_HOME,
      params: { source: 'deeplink' },
    };
    const intent: DeeplinkIntent = {
      target: { type: 'main-stack', routeName: Routes.PERPS.ROOT, params },
    };

    await executeDeeplinkIntent(intent);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, params);
  });

  it('resets a main-stack target above the tabs with Wallet underneath', async () => {
    const params = {
      screen: Routes.PERPS.PERPS_HOME,
      params: { source: 'deeplink' },
    };
    const intent: DeeplinkIntent = {
      target: { type: 'main-stack', routeName: Routes.PERPS.ROOT, params },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 0,
              routes: [{ name: Routes.WALLET.HOME }],
            },
          },
          { name: Routes.PERPS.ROOT, params },
        ],
      }),
    );
  });

  it('resets a params-only main-stack target (no nested screen)', async () => {
    const intent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: Routes.PERPS.TUTORIAL,
        params: { isFromDeeplink: true },
      },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 0,
              routes: [{ name: Routes.WALLET.HOME }],
            },
          },
          {
            name: Routes.PERPS.TUTORIAL,
            params: { isFromDeeplink: true },
          },
        ],
      }),
    );
  });

  it('activates backTab before navigating to the main-stack target (warm)', async () => {
    const intent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: Routes.WALLET.RWA_TOKENS_FULL_VIEW,
        backTab: Routes.TRENDING_VIEW,
      },
    };

    await executeDeeplinkIntent(intent);

    expect(mockNavigate).toHaveBeenNthCalledWith(1, Routes.TRENDING_VIEW);
    expect(mockNavigate).toHaveBeenNthCalledWith(
      2,
      Routes.WALLET.RWA_TOKENS_FULL_VIEW,
    );
  });

  it('seeds backTab as the focused tab in HOME_TABS for a main-stack cold-start', async () => {
    const intent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: Routes.WALLET.RWA_TOKENS_FULL_VIEW,
        backTab: Routes.TRENDING_VIEW,
      },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 1,
              routes: [
                { name: Routes.WALLET.HOME },
                { name: Routes.TRENDING_VIEW },
              ],
            },
          },
          { name: Routes.WALLET.RWA_TOKENS_FULL_VIEW },
        ],
      }),
    );
  });

  it('uses flat Browser params when resetting to a startup target tab', async () => {
    const browserParams = {
      newTabUrl: 'https://example.com',
      linkType: 'external',
      timestamp: 123,
    };
    const intent: DeeplinkIntent = {
      target: {
        type: 'home-tab',
        routeName: Routes.BROWSER.HOME,
        params: browserParams,
      },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 1,
              routes: [
                { name: Routes.WALLET.HOME },
                {
                  name: Routes.BROWSER.HOME,
                  params: browserParams,
                },
              ],
            },
          },
        ],
      }),
    );
  });

  it('preserves nested Browser params during startup compatibility', async () => {
    const browserParams = {
      screen: Routes.BROWSER.VIEW,
      params: {
        newTabUrl: 'https://example.com/nested',
        linkType: 'external',
        timestamp: 456,
      },
    };
    const intent: DeeplinkIntent = {
      target: {
        type: 'home-tab',
        routeName: Routes.BROWSER.HOME,
        params: browserParams,
      },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 1,
              routes: [
                { name: Routes.WALLET.HOME },
                {
                  name: Routes.BROWSER.HOME,
                  params: browserParams,
                },
              ],
            },
          },
        ],
      }),
    );
  });

  it('places a main-stack Browser target above HOME_TABS during startup reset', async () => {
    const browserParams = {
      screen: Routes.BROWSER.VIEW,
      params: {
        newTabUrl: 'https://example.com/dapp',
        linkType: 'external',
        timestamp: 789,
      },
    };
    const intent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: Routes.BROWSER.HOME,
        params: browserParams,
      },
    };

    await expect(executeStartupDeeplinkIntent(intent)).resolves.toBe(true);

    expect(mockReset).toHaveBeenCalledWith(
      buildHomeNavResetState({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              index: 0,
              routes: [{ name: Routes.WALLET.HOME }],
            },
          },
          {
            name: Routes.BROWSER.HOME,
            params: browserParams,
          },
        ],
      }),
    );
  });
});
