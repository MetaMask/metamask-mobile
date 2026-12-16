import '../../../../../../tests/component-view/mocks';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { AccessibilityInfo, AppState, BackHandler } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';

import {
  KALSHI_KYC_PROBE_NOT_NOW,
  renderPredictNext,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import { strings } from '../../../../../../locales/i18n';
import {
  composePredictNextFundingService,
  configurePredictNextCatalog,
  makePredictNextSummary,
  mockPredictNextMessenger,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import type { PredictFundingService } from '../../services/PredictFundingService';
import { PredictNextRoutes } from '../../navigation/routes';
import { KalshiOnboardingTestIds } from '../../../KYC/Kalshi/KalshiOnboarding.testIds';
import { PredictAmountEntryTestIds } from '../../components/PredictAmountEntry';
import { PredictHomeTestIds } from '../PredictHome/PredictHome.testIds';
import { PredictWithdrawFlowTestIds } from './internal/PredictWithdrawFlow.testIds';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const renderWithdrawFlow = (privacyMode = false) =>
  renderPredictNext(privacyMode);

const DESTINATION_ADDRESS = '0xcDe7CE585799F1FCA8a37C7599935ea275819B9c';
const PREVIEW_ID = 'b3c2a1d0-1111-4222-8333-444455556666';
/** A quote the screen obtains after the first one expires. */
const FRESH_PREVIEW_ID = 'e7f8a9b0-2222-4333-8444-555566667777';

const PREVIEW_URL = /\/withdrawals\/preview$/u;
const COMMIT_URL = /\/withdrawals\/([^/]+)\/commit$/u;
const OBSERVE_URL = /\/withdrawals\/[0-9a-f-]{36}$/u;

/** Slow cellular doubles the first receipt-poll step, so the terminal status
 * lands after the production 4s budget; this is the async boundary. */
const SLOW_CELLULAR_SETTLE_TIMEOUT_MS = 6_000;

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();

interface FetchReply {
  status?: number;
  body: unknown;
}

const previewOf = (overrides: Record<string, unknown> = {}) => ({
  previewId: PREVIEW_ID,
  venueId: 'kalshi',
  currency: 'USD',
  mode: 'fixed',
  requestedAmount: '5.00',
  destination: {
    address: DESTINATION_ADDRESS,
    network: 'base',
    source: 'configured_demo',
  },
  expiresAt: new Date(Date.now() + 30_000).toISOString(),
  ...overrides,
});

const registeredPreviewOf = (overrides: Record<string, unknown> = {}) =>
  previewOf({
    destination: {
      address: DESTINATION_ADDRESS,
      network: 'base',
      source: 'registered',
    },
    ...overrides,
  });

const receiptOf = (overrides: Record<string, unknown> = {}) => ({
  operationId: 'd4e5f6a7-1111-4222-8333-444455556666',
  previewId: PREVIEW_ID,
  venueId: 'kalshi',
  currency: 'USD',
  mode: 'fixed',
  status: 'processing',
  needsManualReview: false,
  requestedAmount: '5.00',
  withdrawnAmount: null,
  venueTransferId: null,
  destination: {
    address: DESTINATION_ADDRESS,
    network: 'base',
    source: 'configured_demo',
  },
  createdAt: new Date().toISOString(),
  resolvedAt: null,
  ...overrides,
});

const reply = ({ status = 200, body }: FetchReply): Response => {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
  response.clone = () => response;
  return response;
};

/** The withdrawal routes only: preview, commit, and the receipt read. */
const stubWithdrawals = ({
  preview = () => ({ body: previewOf() }),
  commit = () => ({ status: 201, body: receiptOf() }),
  observe = () => ({ body: receiptOf() }),
}: {
  preview?: (body: { amount?: string; sweepAll?: true }) => FetchReply;
  commit?: () => FetchReply | Promise<FetchReply>;
  observe?: () => FetchReply | Promise<FetchReply>;
} = {}) => {
  fetchMock.mockImplementation(async (url, init) => {
    const href = String(url);
    if (PREVIEW_URL.test(href)) {
      const body = JSON.parse(String(init?.body)) as {
        amount?: string;
        sweepAll?: true;
      };
      return reply(preview(body));
    }
    if (COMMIT_URL.test(href)) {
      return reply(await commit());
    }
    if (OBSERVE_URL.test(href) && init?.method === 'GET') {
      return reply(await observe());
    }
    return reply({ status: 404, body: { code: 'not_found' } });
  });
};

const previewBodies = (): { amount?: string; sweepAll?: true }[] =>
  fetchMock.mock.calls
    .filter(([url]) => PREVIEW_URL.test(String(url)))
    .map(([, init]) =>
      init?.body
        ? (JSON.parse(String(init.body)) as {
            amount?: string;
            sweepAll?: true;
          })
        : {},
    );

const commitBodies = (): unknown[] =>
  fetchMock.mock.calls
    .filter(([url]) => COMMIT_URL.test(String(url)))
    .map(([, init]) =>
      init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
    );

/** The Preview each Commit referenced, read from its `/withdrawals/:id/commit`
 * route, so a replay of an expired quote is visible. */
const commitPreviewIds = (): string[] =>
  fetchMock.mock.calls
    .map(([url]) => COMMIT_URL.exec(String(url)))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => match[1]);

/** Every other read: Home's Feeds read empty, the rest undefined. */
const answerOtherReads = async (action: string, feedId: string) => {
  if (action === 'PredictMarketDataService:getFeed') {
    return { venueId: 'kalshi', id: feedId, title: '', events: [] };
  }
  if (action === 'PredictPortfolioService:getPortfolioSummary') {
    return makePredictNextSummary();
  }
  return undefined;
};

/** Home's Balance read, which is what the screen validates against. */
const stubBalance = (available = '12.34') =>
  mockPredictNextMessenger((action: string, _venueId: never, feedId: never) => {
    if (action === 'PredictPortfolioService:getBalance') {
      return Promise.resolve({
        venueId: 'kalshi',
        currency: 'USD',
        available,
      });
    }
    return answerOtherReads(action, feedId);
  });

const openWithdrawFlow = async () => {
  fireEvent.press(await screen.findByTestId(PredictHomeTestIds.WITHDRAW));
  await screen.findByTestId(PredictWithdrawFlowTestIds.SCREEN);
};

const typeAmount = (amount: string) => {
  for (const key of amount) {
    fireEvent.press(
      screen.getByTestId(PredictAmountEntryTestIds.KEYPAD_KEY(key)),
    );
  }
};

/** `Engine.context` types stateless services as optional, so the composed
 * instance is read through one named narrowing rather than an inline cast. */
const fundingServiceContext = (): {
  PredictFundingService: PredictFundingService;
} =>
  Engine.context as unknown as { PredictFundingService: PredictFundingService };

const withdrawService = (): PredictFundingService =>
  fundingServiceContext().PredictFundingService;

describe('PredictWithdrawFlow', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    // React Native's jest AppState stands in as a jest.fn, which no service
    // reads as foreground; observation only runs while the app is active.
    AppState.currentState = 'active';
    resetPredictNextCatalog();
    stubBalance();
    stubWithdrawals();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    (Engine.context as Record<string, unknown>).PredictFundingService =
      composePredictNextFundingService();
  });

  afterEach(() => {
    // Observation must not outlive its test.
    withdrawService().destroy();
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  it('quotes a fixed amount and commits it by preview id only', async () => {
    stubWithdrawals({
      commit: () => ({
        status: 201,
        body: receiptOf({
          status: 'settled',
          withdrawnAmount: '5.00',
          resolvedAt: new Date().toISOString(),
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT),
    ).toHaveTextContent('$5.00');
    // The Commit carries no identity, destination, or idempotency key.
    expect(commitBodies()).toEqual([{}]);
  });

  it('puts manual review ahead of the status body', async () => {
    stubWithdrawals({
      commit: () => ({
        status: 201,
        body: receiptOf({ needsManualReview: true }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByText(
        strings('predict_next.withdraw.status.manual_review.title'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('predict_next.withdraw.status.manual_review.body'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.status('processing')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('predict_next.withdraw.status.processing.body'),
      ),
    ).not.toBeOnTheScreen();
  });

  it('rejects an amount below the one dollar minimum without calling the backend', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('0.50');

    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.AMOUNT_ERROR),
    ).toHaveTextContent('The minimum withdrawal is $1.00.');
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.AMOUNT_ERROR),
    ).toHaveProp('accessibilityRole', 'alert');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await act(async () => undefined);
    expect(previewBodies()).toEqual([]);
  });

  it('rejects an amount above the available balance without calling the backend', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('20.00');

    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.AMOUNT_ERROR),
    ).toHaveTextContent('Enter an amount within your available balance.');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await act(async () => undefined);
    expect(previewBodies()).toEqual([]);
  });

  it('exposes the keyed amount as the amount display value', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();
    const display = () => screen.getByTestId(PredictAmountEntryTestIds.DISPLAY);

    // The figure is an output, so the digits must be the accessible value or
    // a grouped element announces only "Amount".
    expect(display()).toHaveAccessibilityValue({ text: '$0' });

    typeAmount('5.00');
    expect(display()).toHaveAccessibilityValue({ text: '$5.00' });

    fireEvent.press(
      screen.getByTestId(PredictAmountEntryTestIds.KEYPAD_KEY('delete')),
    );
    expect(display()).toHaveAccessibilityValue({ text: '$5.0' });
  });

  it('sends a trailing-dot amount without the dot', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.');

    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.AMOUNT_ERROR),
    ).not.toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    expect(previewBodies()).toEqual([{ amount: '5' }]);
  });

  it('shows the destination read-only with the sandbox wallet notice', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();
    // The payout account is the Venue's, so the entry step names it and
    // offers nothing to change.
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.RECEIVE_VALUE),
    ).toHaveTextContent('Sandbox wallet');
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    const destination = await screen.findByTestId(
      PredictWithdrawFlowTestIds.DESTINATION,
    );
    expect(destination).toHaveTextContent(DESTINATION_ADDRESS);
    expect(destination).toHaveStyle({ textAlign: 'right' });
    expect(destination).toHaveProp('numberOfLines', 1);
    expect(destination).toHaveProp('ellipsizeMode', 'middle');
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.SANDBOX_NOTICE),
    ).toBeOnTheScreen();
    expect(
      within(
        screen.getByTestId(PredictWithdrawFlowTestIds.NETWORK_VALUE),
      ).getByText('base'),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByTestId(PredictWithdrawFlowTestIds.COPY_DESTINATION),
    );
    expect(Clipboard.setString).toHaveBeenCalledWith(DESTINATION_ADDRESS);
    expect(
      within(screen.getByTestId(PredictWithdrawFlowTestIds.FEE)).getByText(
        'No fee',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.EXPIRY),
    ).toHaveTextContent(/Quote expires at/u);
    // There is no edit affordance for the destination.
    expect(
      screen.queryByTestId(PredictAmountEntryTestIds.DISPLAY),
    ).not.toBeOnTheScreen();
  });

  it('shows the registered destination notice without the sandbox notice', async () => {
    stubWithdrawals({ preview: () => ({ body: registeredPreviewOf() }) });
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.DESTINATION),
    ).toHaveTextContent(DESTINATION_ADDRESS);
    expect(
      screen.getByTestId(
        PredictWithdrawFlowTestIds.REGISTERED_DESTINATION_NOTICE,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.SANDBOX_NOTICE),
    ).not.toBeOnTheScreen();
  });

  it('keeps the sandbox notice for the configured_demo destination', async () => {
    stubWithdrawals();
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.SANDBOX_NOTICE),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PredictWithdrawFlowTestIds.REGISTERED_DESTINATION_NOTICE,
      ),
    ).not.toBeOnTheScreen();
  });

  it('masks the available balance, confirmed amount, and destination in privacy mode', async () => {
    const availableBalanceCopy = strings(
      'predict_next.withdraw.available_balance',
      { amount: '$12.34' },
    );

    renderWithdrawFlow(true);
    await openWithdrawFlow();

    const availableBalance = screen.getByTestId(
      PredictWithdrawFlowTestIds.AVAILABLE_BALANCE,
    );
    expect(availableBalance).toHaveTextContent(/^•+$/u);
    expect(screen.queryByLabelText(/12\.34/u)).not.toBeOnTheScreen();
    expect(screen.queryByText(availableBalanceCopy)).not.toBeOnTheScreen();

    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);

    expect(screen.queryByText('$5.00')).not.toBeOnTheScreen();
    expect(screen.queryByText(DESTINATION_ADDRESS)).not.toBeOnTheScreen();
  });

  it('shows the available balance in plain text when privacy mode is off', async () => {
    renderWithdrawFlow();
    await openWithdrawFlow();

    expect(
      await screen.findByText(
        strings('predict_next.withdraw.available_balance', {
          amount: '$12.34',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('distinguishes an unreadable balance from a zero balance', async () => {
    mockPredictNextMessenger(
      (action: string, _venueId: never, feedId: never) => {
        if (action === 'PredictPortfolioService:getBalance') {
          return Promise.reject(new Error('unreachable'));
        }
        return answerOtherReads(action, feedId);
      },
    );

    renderWithdrawFlow();
    await openWithdrawFlow();

    expect(
      await screen.findByText(
        strings('predict_next.withdraw.balance_unavailable'),
      ),
    ).toBeOnTheScreen();
  });

  it('disables Continue and shows the offline banner with no connection', async () => {
    netInfoMock.__setMockNetInfo({ type: 'none', isInternetReachable: false });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');

    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.OFFLINE_BANNER),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictAmountEntryTestIds.KEYPAD_KEY('5')),
    ).toBeDisabled();
    expect(
      screen.getByTestId(PredictAmountEntryTestIds.KEYPAD_KEY('delete')),
    ).toHaveProp('accessibilityState', { disabled: true });
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await act(async () => undefined);
    expect(previewBodies()).toEqual([]);
  });

  it('observes the operation on a slow cellular connection', async () => {
    netInfoMock.__setMockNetInfo({
      type: 'cellular',
      isInternetReachable: true,
      details: { cellularGeneration: '3g' },
    });
    stubWithdrawals({
      observe: () => ({
        body: receiptOf({
          status: 'settled',
          withdrawnAmount: '5.00',
          resolvedAt: new Date().toISOString(),
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    // The screen hands its tier to the polling hook, which reads the receipt
    // back. The step length is a hook-level concern
    // (`useWithdrawReceipt.test.ts`); here the tier must simply not stop
    // observation short of a terminal status.
    expect(
      await screen.findByTestId(
        PredictWithdrawFlowTestIds.status('settled'),
        {},
        // The settled status arrives through the deposit polling backoff,
        // which can outlast the 5s default on a loaded CV shard.
        { timeout: SLOW_CELLULAR_SETTLE_TIMEOUT_MS },
      ),
    ).toBeOnTheScreen();
    expect(
      fetchMock.mock.calls.filter(
        ([url, init]) =>
          OBSERVE_URL.test(String(url)) && init?.method === 'GET',
      ).length,
    ).toBeGreaterThan(0);
  });

  it('hands a step-up verification rejection to KYC and returns home', async () => {
    stubWithdrawals({
      commit: () => ({
        status: 201,
        body: receiptOf({
          status: 'rejected',
          rejectionCode: 'step_up_verification_required',
          withdrawnAmount: null,
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    const stepUpProbe = getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP);
    await waitFor(() =>
      expect(screen.getByTestId(stepUpProbe)).toBeOnTheScreen(),
    );
    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    const kycProbe = getRouteProbeTestId(PredictNextRoutes.KALSHI_ONBOARDING);
    await waitFor(() => expect(screen.getByTestId(kycProbe)).toBeOnTheScreen());
    fireEvent.press(screen.getByTestId(KALSHI_KYC_PROBE_NOT_NOW));

    // Back from KYC reveals Home above nothing: the refused Withdraw left the
    // stack with the step-up page, so Not now cannot land on it again.
    await waitFor(() => {
      expect(screen.queryByTestId(kycProbe)).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP),
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictWithdrawFlowTestIds.SCREEN),
      ).not.toBeOnTheScreen();
      expect(screen.getByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
    });
  });

  it('opens the step-up page when the preview is refused', async () => {
    stubWithdrawals({
      preview: () => ({
        status: 403,
        body: { code: 'step_up_verification_required' },
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    await waitFor(() =>
      expect(
        screen.getByTestId(
          getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP),
        ),
      ).toBeOnTheScreen(),
    );
  });

  it('keeps an unknown commit outcome when the recovery read also fails', async () => {
    stubWithdrawals({
      commit: () => ({
        status: 403,
        body: { code: 'step_up_verification_required' },
      }),
      observe: () => {
        throw new TypeError('Still offline');
      },
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    // The Commit refused with a step-up, but the reply proves nothing about
    // the Venue, and the read that would prove it failed: the withdrawal may
    // have been placed, so its status stays on screen instead of a handoff.
    await waitFor(() =>
      expect(
        screen.getByText(strings('predict_next.withdraw.outcome_unknown')),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.queryByTestId(
        getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP),
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps an unknown commit outcome when the recovery read is refused', async () => {
    stubWithdrawals({
      // The reply never arrives, so the app must read back what happened.
      commit: () => {
        throw new TypeError('Connection lost after submission');
      },
      // That read is itself refused with a step-up, which says nothing about
      // the Venue: the withdrawal may still have been placed.
      observe: () => ({
        status: 403,
        body: { code: 'step_up_verification_required' },
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    await waitFor(() =>
      expect(
        screen.getByText(strings('predict_next.withdraw.outcome_unknown')),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.RETRY),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP),
      ),
    ).not.toBeOnTheScreen();
  });

  it('explains an insufficient balance rejection', async () => {
    stubWithdrawals({
      commit: () => ({
        status: 201,
        body: receiptOf({
          status: 'rejected',
          rejectionCode: 'insufficient_balance',
          withdrawnAmount: null,
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_REJECTION),
    ).toHaveTextContent('Not enough balance');
  });

  it('returns to entry with the amount when the preview expired at commit time', async () => {
    let previewCount = 0;
    let commitCount = 0;
    stubWithdrawals({
      preview: () =>
        previewCount++ === 0
          ? { body: previewOf() }
          : { body: previewOf({ previewId: FRESH_PREVIEW_ID }) },
      commit: () =>
        commitCount++ === 0
          ? {
              status: 410,
              body: { code: 'preview_expired', outcome: 'not_placed' },
            }
          : {
              status: 201,
              body: receiptOf({
                previewId: FRESH_PREVIEW_ID,
                status: 'settled',
                withdrawnAmount: '5.00',
                resolvedAt: new Date().toISOString(),
              }),
            },
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.ERROR),
    ).toHaveTextContent(strings('predict_next.withdraw.error.preview_expired'));
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictAmountEntryTestIds.DISPLAY),
    ).toHaveTextContent('$5.00', { exact: true });

    fireEvent.press(
      screen.getByTestId(PredictAmountEntryTestIds.KEYPAD_KEY('delete')),
    );
    expect(
      screen.getByTestId(PredictAmountEntryTestIds.DISPLAY),
    ).toHaveTextContent('$5.0', { exact: true });
    typeAmount('0');

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    expect(previewBodies()).toEqual([{ amount: '5.00' }, { amount: '5.00' }]);
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.ERROR),
    ).not.toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT),
    ).toHaveTextContent('$5.00');
    expect(commitPreviewIds()).toEqual([PREVIEW_ID, FRESH_PREVIEW_ID]);
    expect(commitBodies()).toEqual([{}, {}]);
  });

  it('returns to entry when the submitted preview was deleted without an operation', async () => {
    stubWithdrawals({
      commit: () => ({ status: 404, body: { code: 'preview_not_found' } }),
      observe: () => ({ status: 404, body: { code: 'operation_not_found' } }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.ERROR),
    ).toHaveTextContent(strings('predict_next.withdraw.error.generic'));
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.RETRY),
    ).not.toBeOnTheScreen();
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it('recovers a concurrent operation before discarding a missing preview', async () => {
    stubWithdrawals({
      commit: () => ({ status: 404, body: { code: 'preview_not_found' } }),
      observe: () => ({
        body: receiptOf({
          status: 'settled',
          withdrawnAmount: '5.00',
          resolvedAt: new Date().toISOString(),
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT),
    ).toHaveTextContent('$5.00');
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.CONTINUE),
    ).not.toBeOnTheScreen();
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it('offers a fresh quote when the recovery read finds no operation', async () => {
    const observe = jest.fn(() => ({
      status: 404,
      body: { code: 'operation_not_found' },
    }));
    stubWithdrawals({
      commit: () => ({ status: 503, body: { code: 'venue_unavailable' } }),
      observe,
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    // Nothing was relayed, so the amount is kept and a new quote is required
    // instead of trapping the person in an outcome-unknown screen.
    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONTINUE),
    ).toBeOnTheScreen();
    expect(observe).toHaveBeenCalledTimes(1);
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it('recovers an accepted withdrawal after the commit response is lost', async () => {
    const observe = jest.fn(() => ({
      body: receiptOf({
        status: 'settled',
        withdrawnAmount: '5.00',
        resolvedAt: new Date().toISOString(),
      }),
    }));
    stubWithdrawals({
      commit: () => {
        throw new TypeError('Connection lost after submission');
      },
      observe,
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT),
    ).toHaveTextContent('$5.00');
    expect(observe).toHaveBeenCalledTimes(1);
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    ).not.toBeOnTheScreen();
    expect(screen.getByTestId(PredictWithdrawFlowTestIds.DONE)).toBeEnabled();
  });

  it('retains the submitted preview while both commit and recovery are unavailable', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const hardwareBack = jest.spyOn(BackHandler, 'addEventListener');
    stubWithdrawals({
      commit: () => {
        throw new TypeError('Connection lost');
      },
      observe: () => {
        throw new TypeError('Still offline');
      },
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );

    await waitFor(() =>
      expect(
        screen.getByText(strings('predict_next.withdraw.outcome_unknown')),
      ).toBeOnTheScreen(),
    );
    expect(screen.getByTestId(PredictWithdrawFlowTestIds.BACK)).toBeDisabled();
    const backListener = hardwareBack.mock.calls
      .filter(([event]) => event === 'hardwareBackPress')
      .slice(-1)[0]?.[1] as (() => boolean | null | undefined) | undefined;
    expect(backListener).toBeDefined();
    act(() => {
      backListener?.();
    });
    expect(
      screen.getByTestId(PredictWithdrawFlowTestIds.SCREEN),
    ).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(
      strings('predict_next.withdraw.outcome_unknown'),
    );
    expect(
      screen.queryByTestId(PredictWithdrawFlowTestIds.DONE),
    ).not.toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.RETRY));

    await waitFor(() =>
      expect(
        screen.getByText(strings('predict_next.withdraw.outcome_unknown')),
      ).toBeOnTheScreen(),
    );
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it('starts one recovery read while a check is in flight', async () => {
    let releaseRecovery: (value: FetchReply) => void = () => undefined;
    const hangingRead = new Promise<FetchReply>((resolve) => {
      releaseRecovery = resolve;
    });
    const observe = jest
      .fn<FetchReply | Promise<FetchReply>, []>()
      .mockImplementationOnce(() => {
        throw new TypeError('Still offline');
      })
      .mockReturnValueOnce(hangingRead);
    stubWithdrawals({
      commit: () => {
        throw new TypeError('Connection lost');
      },
      observe,
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );
    await screen.findByText(strings('predict_next.withdraw.outcome_unknown'));

    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.RETRY));
    await waitFor(() => expect(observe).toHaveBeenCalledTimes(2));

    // The retry is disabled and re-pressing it cannot start a second read,
    // so a not-found cannot race a receipt into the input phase.
    expect(screen.getByTestId(PredictWithdrawFlowTestIds.RETRY)).toBeDisabled();
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.RETRY));
    expect(observe).toHaveBeenCalledTimes(2);

    await act(async () => {
      releaseRecovery({
        body: receiptOf({
          status: 'settled',
          withdrawnAmount: '5.00',
          resolvedAt: new Date().toISOString(),
        }),
      });
    });

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.DONE),
    ).toBeEnabled();
    expect(observe).toHaveBeenCalledTimes(2);
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it('announces a settled status reached after polling', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    stubWithdrawals({
      commit: () => ({
        status: 201,
        body: receiptOf({
          status: 'settled',
          withdrawnAmount: '5.00',
          resolvedAt: new Date().toISOString(),
        }),
      }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.status('settled')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('predict_next.withdraw.status.settled.title')),
    ).toHaveProp('accessibilityRole', 'header');
    expect(announce).toHaveBeenCalledWith('Withdrawal sent. $5.00');
  });

  it('lets the person check the same in-progress withdrawal again', async () => {
    const observeCount = () =>
      fetchMock.mock.calls.filter(
        ([url, init]) =>
          OBSERVE_URL.test(String(url)) && init?.method === 'GET',
      ).length;
    stubWithdrawals();

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM);
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONFIRM));

    await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS);
    const readsBeforeCheck = observeCount();

    fireEvent.press(
      screen.getByTestId(PredictWithdrawFlowTestIds.CHECK_WITHDRAWAL),
    );

    // A manual check reads immediately instead of waiting out the backoff.
    await waitFor(() => expect(observeCount()).toBe(readsBeforeCheck + 1));
    // It reads the Preview already on the receipt; it never mints another.
    expect(previewBodies()).toEqual([{ amount: '5.00' }]);
  });

  it.each(['failed', 'returned'] as const)(
    'shows a %s receipt without promising a retry',
    async (status) => {
      stubWithdrawals({
        commit: () => ({
          status: 201,
          body: receiptOf({
            status,
            withdrawnAmount: '5.00',
            resolvedAt: new Date().toISOString(),
          }),
        }),
      });
      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
      );
      expect(
        await screen.findByText(
          strings(`predict_next.withdraw.status.${status}.body`),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictWithdrawFlowTestIds.RETRY),
      ).not.toBeOnTheScreen();
      if (status === 'failed') {
        expect(
          screen.getByTestId(PredictWithdrawFlowTestIds.DONE),
        ).toHaveTextContent('Check balance');
      }
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.DONE));
      expect(
        await screen.findByTestId(PredictHomeTestIds.WITHDRAW),
      ).toBeOnTheScreen();
    },
  );

  it('keeps the setup instruction when the venue account is not enabled', async () => {
    stubWithdrawals({
      preview: () => ({
        status: 403,
        body: { code: 'venue_account_not_enabled' },
      }),
    });
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.ERROR),
    ).toHaveTextContent(
      strings('predict_next.withdraw.error.venue_account_not_enabled'),
    );
    expect(commitBodies()).toEqual([]);
  });

  it.each(['AbortError', 'TimeoutError'])(
    'recovers a %s commit by observing the same preview',
    async (name) => {
      const timeout = new Error('Commit deadline reached');
      timeout.name = name;
      const observe = jest.fn(() => {
        throw new TypeError('Still offline');
      });
      stubWithdrawals({
        commit: () => {
          throw timeout;
        },
        observe,
      });
      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
      );
      expect(
        await screen.findByText(
          strings('predict_next.withdraw.outcome_unknown'),
        ),
      ).toBeOnTheScreen();
      expect(observe).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByTestId(PredictWithdrawFlowTestIds.CONTINUE),
      ).not.toBeOnTheScreen();
    },
  );

  it('retains an unauthenticated commit for observation, never a second POST', async () => {
    const observe = jest.fn(() => ({
      body: receiptOf({
        status: 'settled',
        withdrawnAmount: '5.00',
        resolvedAt: new Date().toISOString(),
      }),
    }));
    stubWithdrawals({
      commit: () => ({ status: 401, body: { code: 'unauthenticated' } }),
      observe,
    });
    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
    fireEvent.press(
      await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
    );
    await waitFor(() =>
      expect(
        screen.getByText(strings('predict_next.withdraw.outcome_unknown')),
      ).toBeOnTheScreen(),
    );
    expect(observe).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.RETRY));
    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT),
    ).toHaveTextContent('$5.00');
    expect(commitPreviewIds()).toEqual([PREVIEW_ID]);
  });

  it('reports an unavailable venue on the preview', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    stubWithdrawals({
      preview: () => ({ status: 503, body: { code: 'venue_unavailable' } }),
    });

    renderWithdrawFlow();
    await openWithdrawFlow();
    typeAmount('5.00');
    fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));

    expect(
      await screen.findByTestId(PredictWithdrawFlowTestIds.ERROR),
    ).toHaveTextContent(
      'The venue is unavailable right now. Try again in a moment.',
    );
    expect(screen.getByTestId(PredictWithdrawFlowTestIds.ERROR)).toHaveProp(
      'accessibilityRole',
      'alert',
    );
    expect(announce).toHaveBeenCalledWith(
      'The venue is unavailable right now. Try again in a moment.',
    );
  });

  it('shows no entry point when the venue does not advertise withdraw', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      actions: ['buy', 'sell'],
    });

    renderWithdrawFlow();

    await screen.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    expect(
      screen.queryByTestId(PredictHomeTestIds.WITHDRAW),
    ).not.toBeOnTheScreen();
  });
  describe('analytics', () => {
    const eventsNamed = (
      trackEvent: jest.SpyInstance,
      name: string,
    ): Record<string, unknown>[] =>
      trackEvent.mock.calls
        .map(([event]) => event as { name: string; properties: object })
        .filter((event) => event.name === name)
        .map((event) => event.properties as Record<string, unknown>);
    const withdrawEvents = (trackEvent: jest.SpyInstance) =>
      eventsNamed(trackEvent, MetaMetricsEvents.PREDICT_WITHDRAW.category);

    it('sends each step and the processing result, with no destination or ID', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      stubWithdrawals({
        commit: () => ({
          status: 201,
          body: receiptOf({ needsManualReview: true }),
        }),
      });

      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
      );
      await screen.findByTestId(
        PredictWithdrawFlowTestIds.status('processing'),
      );

      const events = withdrawEvents(trackEvent);
      expect(events.map((event) => event.status)).toEqual([
        'initiated',
        'preview_requested',
        'preview_viewed',
        'submitted',
        'processing',
      ]);
      expect(events[4]).toEqual(
        expect.objectContaining({
          amount_usd: 5,
          withdraw_mode: 'fixed',
          destination_network: 'base',
          needs_manual_review: true,
          venue: 'kalshi',
        }),
      );
      const sent = JSON.stringify(trackEvent.mock.calls).toLowerCase();
      for (const identifier of [
        DESTINATION_ADDRESS,
        PREVIEW_ID,
        'd4e5f6a7-1111-4222-8333-444455556666',
      ]) {
        expect(sent).not.toContain(identifier.toLowerCase());
      }
    });

    it('sends submit_result_unknown when the commit reply is lost, then the result', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      stubWithdrawals({
        commit: () => {
          throw new TypeError('Connection lost after submission');
        },
        observe: () => ({ body: receiptOf({ status: 'returned' }) }),
      });

      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
      );

      await waitFor(() =>
        expect(withdrawEvents(trackEvent).map((event) => event.status)).toEqual(
          expect.arrayContaining(['submitted', 'returned']),
        ),
      );
    });

    it('sends preview_back and a preview_failed reason', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      let calls = 0;
      stubWithdrawals({
        preview: () => {
          calls += 1;
          return calls === 1
            ? { body: previewOf() }
            : { status: 503, body: { code: 'venue_unavailable' } };
        },
      });

      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM_BACK),
      );
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONTINUE),
      );

      await waitFor(() =>
        expect(withdrawEvents(trackEvent)).toContainEqual(
          expect.objectContaining({
            status: 'preview_failed',
            failure_reason: 'venue_unavailable',
          }),
        ),
      );
      expect(withdrawEvents(trackEvent).map((event) => event.status)).toContain(
        'preview_back',
      );
    });

    it('does not send settled, which no withdrawal reaches yet', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      stubWithdrawals({
        commit: () => ({
          status: 201,
          body: receiptOf({ status: 'settled', withdrawnAmount: '5.00' }),
        }),
      });

      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');
      fireEvent.press(screen.getByTestId(PredictWithdrawFlowTestIds.CONTINUE));
      fireEvent.press(
        await screen.findByTestId(PredictWithdrawFlowTestIds.CONFIRM),
      );
      await screen.findByTestId(PredictWithdrawFlowTestIds.STATUS_AMOUNT);

      expect(
        withdrawEvents(trackEvent).map((event) => event.status),
      ).not.toContain('settled');
    });

    it('sends Predict Balance Viewed once when the balance loads', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');

      renderWithdrawFlow();
      await openWithdrawFlow();
      typeAmount('5.00');

      await waitFor(() =>
        expect(
          eventsNamed(
            trackEvent,
            MetaMetricsEvents.PREDICT_BALANCE_VIEWED.category,
          ),
        ).toEqual([
          expect.objectContaining({
            balance_usd: 12.34,
            has_open_positions: false,
          }),
        ]),
      );
    });
  });
});
