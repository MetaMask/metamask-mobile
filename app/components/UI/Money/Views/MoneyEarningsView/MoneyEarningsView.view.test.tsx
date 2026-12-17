import '../../../../../../tests/component-view/mocks';
import {
  act,
  fireEvent,
  waitFor,
  within,
  type RenderAPI,
} from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { Skeleton } from '@metamask/design-system-react-native';
import type { PositionResponse } from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import Logger from '../../../../../util/Logger';
import { analytics } from '../../../../../util/analytics/analytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics/MetaMetrics.events';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_SURFACE_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import {
  moneyHistoricalEarningsResponse,
  withNeverParticipatedHistory,
  withRangeOverride,
  withZeroEarningsHistory,
} from '../../__fixtures__/moneyInterestHistory';
import { moneyVaultCompositionResponse } from '../../__fixtures__/moneyVaultComposition';
import {
  clearMoneyEarningsApiMocks,
  clearMoneyAllocationApiMocks,
  moneyApyHistoryResponse,
  setupMoneyAllocationApiMock,
  setupMoneyEarningsApiMock,
  withHistoricalApyVaultOverride,
} from '../../../../../../tests/component-view/api-mocking/moneyEarnings';
import {
  renderMoneyEarningsView,
  renderMoneyEarningsViewWithBackRoute,
  renderMoneyEarningsViewWithRoutes,
} from '../../../../../../tests/component-view/renderers/moneyEarnings';
import {
  createRouteNameAndParamsProbe,
  findRouteParams,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import { MoneyVaultCompositionChartTestIds } from './components/MoneyVaultCompositionChart/MoneyVaultCompositionChart.testIds';
import { MoneyVaultCompositionHeroTestIds } from './components/MoneyVaultCompositionHero/MoneyVaultCompositionHero.testIds';
import { MoneyVaultCompositionMarketRowTestIds } from './components/MoneyVaultCompositionMarketRow/MoneyVaultCompositionMarketRow.testIds';
import { MoneyVaultCompositionMarketsTableTestIds } from './components/MoneyVaultCompositionMarketsTable/MoneyVaultCompositionMarketsTable.testIds';
import { AllocationDetailsTestIds } from './components/AllocationDetails/AllocationDetails.testIds';
import { createChartGestureEvent } from './EarningsChart.testUtils';

const STANDARD_POSITIONS_RESPONSE = {
  positions: [
    {
      vault_key: 'standard',
      current_value_usd: '100',
    },
  ],
} as PositionResponse;

const PREMIUM_POSITIONS_RESPONSE = {
  positions: [
    {
      vault_key: 'premium',
      current_value_usd: '100',
    },
  ],
} as PositionResponse;

const TAB_VISIBILITY_CONFIG = {
  standard: {
    earnings: true,
    apy: false,
    allocation: true,
  },
  premium: {
    earnings: false,
    apy: true,
    allocation: true,
  },
};

const renderApyWithFailedLoad = () => {
  let historicalApyRequests = 0;
  const observeHistoricalApyRequest = (): void => {
    historicalApyRequests += 1;
  };

  setupMoneyAllocationApiMock({
    historicalApyStatus: 500,
    onHistoricalApyRequest: observeHistoricalApyRequest,
  });

  return {
    ...renderMoneyEarningsView({
      initialParams: { activeTab: 'apy' },
    }),
    getHistoricalApyRequestCount: (): number => historicalApyRequests,
    observeHistoricalApyRequest,
  };
};

const retryApyRequest = async (
  getByTestId: RenderAPI['getByTestId'],
  observeHistoricalApyRequest: (url: string) => void,
  historicalApyStatus = 200,
): Promise<void> => {
  setupMoneyAllocationApiMock({
    historicalApyStatus,
    onHistoricalApyRequest: observeHistoricalApyRequest,
  });

  await act(async () => {
    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.APY_RETRY));
  });
};

const expectZeroEarningsAcrossRanges = async ({
  findByTestId,
  getByLabelText,
  getByTestId,
  getByText,
  queryByTestId,
  queryByText,
}: RenderAPI): Promise<void> => {
  await findByTestId(MoneyEarningsViewTestIds.EMPTY);
  await waitFor(() =>
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '$0.00',
    ),
  );
  expect(getByText('Oct 18 – Nov 15')).toBeOnTheScreen();
  expect(queryByTestId(MoneyEarningsViewTestIds.ERROR)).not.toBeOnTheScreen();
  expect(queryByTestId(MoneyEarningsViewTestIds.SUMMARY)).not.toBeOnTheScreen();

  fireEvent.press(getByLabelText(strings('money.earnings.range_1w')));

  await waitFor(() => expect(getByText('Nov 15')).toBeOnTheScreen());
  expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
    '$0.00',
  );
  expect(queryByText('Oct 18 – Nov 15')).not.toBeOnTheScreen();
};

describe('MoneyEarningsView', () => {
  beforeEach(() => {
    setupMoneyEarningsApiMock();
  });

  afterEach(() => {
    clearMoneyEarningsApiMocks();
  });

  it('loads complete earnings data for the primary Money account', async () => {
    let requestedUrl = '';
    setupMoneyEarningsApiMock({
      onRequest: (url) => {
        requestedUrl = url;
      },
    });

    const { findByTestId, getByTestId, getByText } = renderMoneyEarningsView();

    expect(
      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL),
    ).toHaveTextContent('+$30.00');
    expect(getByText('Oct 18 – Nov 15')).toBeOnTheScreen();
    expect(
      getByText(strings('money.earnings.payouts_disclaimer_v2')),
    ).toBeOnTheScreen();

    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0)).props
        .accessibilityLabel,
    ).toBe('Oct 18 – Oct 24, +$20.00');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(1)).props
        .accessibilityState,
    ).toEqual({ selected: false, disabled: true });
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(2)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_X_LABEL(0)),
    ).toHaveTextContent('Oct 18');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_X_LABEL(1)),
    ).toHaveTextContent('Nov 8');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_X_LABEL(2)),
    ).toHaveTextContent('Nov 15');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_Y_LABEL(0)),
    ).toHaveTextContent('$20');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_Y_LABEL(1)),
    ).toHaveTextContent('$10');
    expect(
      getByTestId(MoneyEarningsViewTestIds.SUMMARY_ROW_VALUE(0)),
    ).toHaveTextContent('+$10.00');
    expect(
      getByTestId(MoneyEarningsViewTestIds.SUMMARY_ROW_VALUE(1)),
    ).toHaveTextContent('+$20.00');
    expect(
      getByTestId(MoneyEarningsViewTestIds.SUMMARY_ROW_DATE(0)),
    ).toHaveTextContent('Nov 15');
    expect(
      getByTestId(MoneyEarningsViewTestIds.SUMMARY_ROW_DATE(1)),
    ).toHaveTextContent('Oct 18 – Oct 24');

    expect(requestedUrl).toBe(
      'https://money.api.cx.metamask.io/v1/positions/0x1234567890abcdef1234567890abcdef12345678/interest-history?chain_id=143',
    );
  });

  it('changes the selected range when a range filter is pressed', async () => {
    const { findByTestId, getByLabelText, getByTestId } =
      renderMoneyEarningsView();

    await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
    fireEvent.press(getByLabelText(strings('money.earnings.range_1y')));

    expect(
      getByLabelText(strings('money.earnings.range_1y')).props
        .accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$100.00',
    );
  });

  it('updates the hero for the one-week and three-month ranges', async () => {
    const { findByTestId, getByLabelText, getByTestId } =
      renderMoneyEarningsView();

    await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);

    fireEvent.press(getByLabelText(strings('money.earnings.range_1w')));
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$10.00',
    );

    fireEvent.press(getByLabelText(strings('money.earnings.range_3m')));
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$10.00',
    );
    expect(
      within(getByTestId(MoneyEarningsViewTestIds.HERO)).getByText('Nov'),
    ).toBeOnTheScreen();
  });

  it('updates and restores the hero when a chart bar is held and released', async () => {
    const { findByTestId, getByTestId } = renderMoneyEarningsView();

    await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
    const selectedBar = getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0));

    fireEvent(selectedBar, 'pressIn');
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$20.00',
    );
    expect(
      within(getByTestId(MoneyEarningsViewTestIds.HERO)).getByText(
        'Oct 18 – Oct 24',
      ),
    ).toBeOnTheScreen();

    fireEvent(selectedBar, 'pressOut');
    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$30.00',
    );
  });

  it('shows a centered spinner before positions resolve', async () => {
    let resolvePositions: (value: PositionResponse) => void = () => undefined;
    const positionsResponse = new Promise<PositionResponse>((resolve) => {
      resolvePositions = resolve;
    });
    setupMoneyEarningsApiMock({ positionsResponse });
    const { getByTestId, queryByTestId } = renderMoneyEarningsView();

    expect(
      getByTestId(MoneyEarningsViewTestIds.VAULT_LOADING),
    ).toBeOnTheScreen();
    const loadingSpinner = getByTestId(
      MoneyEarningsViewTestIds.VAULT_LOADING_SPINNER,
    );
    expect(loadingSpinner).toBeOnTheScreen();
    expect(loadingSpinner.props.accessible).toBe(true);
    expect(loadingSpinner.props.accessibilityRole).toBe('progressbar');
    expect(loadingSpinner.props.accessibilityLabel).toBe(
      strings('money.earnings.loading_earnings'),
    );
    expect(
      queryByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS),
    ).not.toBeOnTheScreen();

    await act(async () => {
      resolvePositions(STANDARD_POSITIONS_RESPONSE);
    });

    await waitFor(() =>
      expect(
        getByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
      ).toBeOnTheScreen(),
    );
    expect(
      queryByTestId(MoneyEarningsViewTestIds.VAULT_LOADING),
    ).not.toBeOnTheScreen();
  });

  describe('tab visibility', () => {
    it('uses standard visibility for funds in the standard vault', async () => {
      const { getByTestId, queryByTestId } = renderMoneyEarningsView({
        remoteFeatureFlags: {
          earnMoneyEarningsTabVisibility: TAB_VISIBILITY_CONFIG,
        },
      });

      await waitFor(() =>
        expect(
          getByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
        ).toBeOnTheScreen(),
      );

      expect(
        getByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.TAB_APY),
      ).not.toBeOnTheScreen();
    });

    it('uses premium visibility for funds in the premium vault', async () => {
      setupMoneyEarningsApiMock({
        positionsResponse: PREMIUM_POSITIONS_RESPONSE,
      });
      setupMoneyAllocationApiMock();

      try {
        const { getByTestId, queryByTestId } = renderMoneyEarningsView({
          remoteFeatureFlags: {
            earnMoneyEarningsTabVisibility: TAB_VISIBILITY_CONFIG,
          },
        });

        await waitFor(() =>
          expect(
            getByTestId(MoneyEarningsViewTestIds.APY_PANEL),
          ).toBeOnTheScreen(),
        );

        expect(getByTestId(MoneyEarningsViewTestIds.TAB_APY)).toBeOnTheScreen();
        expect(
          getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS),
        ).not.toBeOnTheScreen();
      } finally {
        clearMoneyAllocationApiMocks();
      }
    });

    it('opens the first visible tab when the requested tab is hidden', async () => {
      setupMoneyAllocationApiMock();

      try {
        const { getByTestId, queryByTestId } = renderMoneyEarningsView({
          remoteFeatureFlags: {
            earnMoneyEarningsTabVisibility: {
              standard: {
                earnings: false,
                apy: true,
                allocation: true,
              },
              premium: TAB_VISIBILITY_CONFIG.premium,
            },
          },
          initialParams: { activeTab: 'earnings' },
        });

        await waitFor(() =>
          expect(
            getByTestId(MoneyEarningsViewTestIds.APY_PANEL),
          ).toBeOnTheScreen(),
        );

        expect(getByTestId(MoneyEarningsViewTestIds.TAB_APY)).toBeOnTheScreen();
        expect(
          queryByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS),
        ).not.toBeOnTheScreen();
      } finally {
        clearMoneyAllocationApiMocks();
      }
    });
  });

  it('shows an error and recovers after retry', async () => {
    setupMoneyEarningsApiMock({ status: 500 });
    const { findByTestId, getByText } = renderMoneyEarningsView();

    expect(
      await findByTestId(MoneyEarningsViewTestIds.ERROR),
    ).toBeOnTheScreen();

    setupMoneyEarningsApiMock();
    await act(async () => {
      fireEvent.press(getByText(strings('money.earnings.retry')));
    });

    expect(
      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL),
    ).toHaveTextContent('+$30.00');
  });

  it('shows zero earnings and empty state for users who never participated', async () => {
    setupMoneyEarningsApiMock({
      response: withNeverParticipatedHistory(moneyHistoricalEarningsResponse),
    });

    await expectZeroEarningsAcrossRanges(renderMoneyEarningsView());
  });

  it('shows zero earnings and empty state for available zero ranges', async () => {
    setupMoneyEarningsApiMock({
      response: withZeroEarningsHistory(moneyHistoricalEarningsResponse),
    });

    await expectZeroEarningsAcrossRanges(renderMoneyEarningsView());
  });

  it('shows unavailable-range error without a summary', async () => {
    const response = withRangeOverride(
      moneyHistoricalEarningsResponse,
      '30d',
      (range) => ({
        ...range,
        availability: {
          earnings: 'unavailable',
          usd_pricing: 'unavailable',
        },
        totals: {
          interest_earned_musd_assets: null,
          interest_earned_usd: null,
        },
        buckets: [
          {
            ...range.buckets[0],
            availability: {
              earnings: 'unavailable',
              usd_pricing: 'unavailable',
            },
            unavailable_reasons: ['historical_price_missing'],
            interest_earned_musd_assets: null,
            interest_earned_usd: null,
            musd_price_usd: null,
            price_as_of: null,
            price_source: null,
          },
        ],
      }),
    );
    setupMoneyEarningsApiMock({ response });

    const { findByTestId, queryByTestId } = renderMoneyEarningsView();

    expect(
      await findByTestId(MoneyEarningsViewTestIds.ERROR),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyEarningsViewTestIds.SUMMARY),
    ).not.toBeOnTheScreen();
  });

  it('shows an error without a summary when the service returns an invalid timestamp', async () => {
    setupMoneyEarningsApiMock({
      response: {
        ...moneyHistoricalEarningsResponse,
        updated_through: 'not-a-date',
      },
    });

    const { findByTestId, queryByTestId } = renderMoneyEarningsView();

    expect(
      await findByTestId(MoneyEarningsViewTestIds.ERROR),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyEarningsViewTestIds.SUMMARY),
    ).not.toBeOnTheScreen();
  });

  describe('analytics', () => {
    let trackEventSpy: jest.SpyInstance;

    beforeEach(() => {
      trackEventSpy = jest.spyOn(analytics, 'trackEvent');
    });

    afterEach(() => {
      trackEventSpy.mockRestore();
    });

    const findEvent = (eventName: string) =>
      trackEventSpy.mock.calls
        .map((call: unknown[]) => call[0])
        .filter(
          (event: unknown) =>
            typeof event === 'object' &&
            event !== null &&
            'name' in event &&
            (event as Record<string, unknown>).name === eventName,
        ) as Record<string, unknown>[];

    it('tracks screen viewed on mount', async () => {
      const { findByTestId } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);

      const viewedEvents = findEvent(
        MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
      );
      const screenViewed = viewedEvents.find(
        (e) =>
          (e.properties as Record<string, unknown>).surface_type ===
          MONEY_SURFACE_TYPES.SCREEN,
      );

      expect(screenViewed).toEqual(
        expect.objectContaining({
          name: MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
          properties: expect.objectContaining({
            screen_name: SCREEN_NAMES.MONEY_EARNINGS,
            surface_type: MONEY_SURFACE_TYPES.SCREEN,
          }),
        }),
      );
    });

    it('tracks component viewed for the default earnings tab on mount', async () => {
      const { findByTestId } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);

      const viewedEvents = findEvent(
        MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
      );
      const componentViewed = viewedEvents.find(
        (e) =>
          (e.properties as Record<string, unknown>).surface_type ===
            MONEY_SURFACE_TYPES.COMPONENT &&
          (e.properties as Record<string, unknown>).component_name ===
            COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_EARNINGS,
      );

      expect(componentViewed).toEqual(
        expect.objectContaining({
          name: MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
          properties: expect.objectContaining({
            screen_name: SCREEN_NAMES.MONEY_EARNINGS,
            component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_EARNINGS,
            surface_type: MONEY_SURFACE_TYPES.COMPONENT,
          }),
        }),
      );
    });

    it('tracks surface clicked when switching to the APY tab', async () => {
      setupMoneyAllocationApiMock();

      try {
        const { findByTestId, getByTestId } = renderMoneyEarningsView();

        await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
        trackEventSpy.mockClear();

        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
              properties: expect.objectContaining({
                screen_name: SCREEN_NAMES.MONEY_EARNINGS,
                component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY,
                redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
                redirect_target_type: 'screen',
              }),
            }),
          ),
        );
      } finally {
        clearMoneyAllocationApiMocks();
      }
    });

    it('does not track surface clicked when re-pressing the active tab', async () => {
      const { findByTestId, getByTestId } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
      trackEventSpy.mockClear();

      fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS));

      const surfaceClicked = findEvent(
        MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
      );

      expect(surfaceClicked).toHaveLength(0);
    });

    it('tracks button clicked when changing the earnings range', async () => {
      const { findByTestId, getByLabelText } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
      trackEventSpy.mockClear();

      fireEvent.press(getByLabelText(strings('money.earnings.range_1y')));

      await waitFor(() =>
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
            properties: expect.objectContaining({
              screen_name: SCREEN_NAMES.MONEY_EARNINGS,
              component_name:
                COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_RANGE_SELECTOR,
              button_type: MONEY_BUTTON_TYPES.TEXT,
              button_intent: MONEY_BUTTON_INTENTS.FILTER,
              label_en: strings('money.earnings.range_1y', { locale: 'en' }),
              label_localized: strings('money.earnings.range_1y'),
            }),
          }),
        ),
      );
    });

    it('tracks button clicked when retrying earnings history', async () => {
      setupMoneyEarningsApiMock({ status: 500 });
      const { findByTestId, getByText } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.ERROR);
      trackEventSpy.mockClear();

      setupMoneyEarningsApiMock();
      fireEvent.press(getByText(strings('money.earnings.retry')));

      await waitFor(() =>
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
            properties: expect.objectContaining({
              screen_name: SCREEN_NAMES.MONEY_EARNINGS,
              component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_EARNINGS,
              button_type: MONEY_BUTTON_TYPES.TEXT,
              button_intent: MONEY_BUTTON_INTENTS.REFRESH_DATA,
              label_en: strings('money.earnings.retry', { locale: 'en' }),
              label_localized: strings('money.earnings.retry'),
            }),
          }),
        ),
      );
    });

    it('tracks chart interaction surface clicked only once on earnings chart', async () => {
      const { findByTestId, getByTestId } = renderMoneyEarningsView();

      await findByTestId(MoneyEarningsViewTestIds.HERO_TOTAL);
      trackEventSpy.mockClear();

      const bar = getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0));
      fireEvent(bar, 'pressIn');

      await waitFor(() =>
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
            properties: expect.objectContaining({
              component_name: COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_CHART,
              redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
            }),
          }),
        ),
      );

      const countAfterFirst = findEvent(
        MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
      ).filter(
        (e) =>
          (e.properties as Record<string, unknown>).component_name ===
          COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_CHART,
      ).length;

      fireEvent(bar, 'pressOut');
      fireEvent(bar, 'pressIn');

      const countAfterSecond = findEvent(
        MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
      ).filter(
        (e) =>
          (e.properties as Record<string, unknown>).component_name ===
          COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_CHART,
      ).length;

      expect(countAfterFirst).toBe(1);
      expect(countAfterSecond).toBe(1);
    });

    describe('APY tab', () => {
      beforeEach(() => {
        setupMoneyAllocationApiMock();
      });

      afterEach(() => {
        clearMoneyAllocationApiMocks();
      });

      it('tracks component viewed on APY tab mount', async () => {
        const { findByTestId } = renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

        await findByTestId(MoneyEarningsViewTestIds.APY_HERO);

        const viewedEvents = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
        );
        const componentViewed = viewedEvents.find(
          (e) =>
            (e.properties as Record<string, unknown>).surface_type ===
              MONEY_SURFACE_TYPES.COMPONENT &&
            (e.properties as Record<string, unknown>).component_name ===
              COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY,
        );

        expect(componentViewed).toEqual(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
            properties: expect.objectContaining({
              screen_name: SCREEN_NAMES.MONEY_EARNINGS,
              component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY,
              surface_type: MONEY_SURFACE_TYPES.COMPONENT,
            }),
          }),
        );
      });

      it('tracks button clicked when changing the APY range', async () => {
        const { findByTestId, getByTestId } = renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

        await findByTestId(MoneyEarningsViewTestIds.APY_HERO);
        trackEventSpy.mockClear();

        fireEvent.press(
          getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1W')),
        );

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
              properties: expect.objectContaining({
                screen_name: SCREEN_NAMES.MONEY_EARNINGS,
                component_name: COMPONENT_NAMES.MONEY_APY_RANGE_SELECTOR,
                button_type: MONEY_BUTTON_TYPES.TEXT,
                button_intent: MONEY_BUTTON_INTENTS.FILTER,
                label_en: strings('money.earnings.range_1w', {
                  locale: 'en',
                }),
                label_localized: strings('money.earnings.range_1w'),
              }),
            }),
          ),
        );
      });

      it('tracks button clicked when retrying APY history', async () => {
        const { findByTestId, getByTestId } = renderApyWithFailedLoad();

        await findByTestId(MoneyEarningsViewTestIds.APY_ERROR);
        trackEventSpy.mockClear();

        setupMoneyAllocationApiMock();
        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.APY_RETRY));

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
              properties: expect.objectContaining({
                screen_name: SCREEN_NAMES.MONEY_EARNINGS,
                component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY,
                button_type: MONEY_BUTTON_TYPES.TEXT,
                button_intent: MONEY_BUTTON_INTENTS.REFRESH_DATA,
                label_en: strings('money.earnings.apy_retry', {
                  locale: 'en',
                }),
                label_localized: strings('money.earnings.apy_retry'),
              }),
            }),
          ),
        );
      });

      it('tracks chart interaction surface clicked only once on APY chart scrub', async () => {
        const { findByTestId, getByTestId } = renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

        await findByTestId(MoneyEarningsViewTestIds.APY_CHART);
        trackEventSpy.mockClear();

        const plot = getByTestId(MoneyEarningsViewTestIds.APY_CHART_PLOT);

        act(() => {
          plot.props.onResponderGrant(createChartGestureEvent(0), {});
        });

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
              properties: expect.objectContaining({
                component_name: COMPONENT_NAMES.MONEY_APY_CHART,
                redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
              }),
            }),
          ),
        );

        const countAfterFirst = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
        ).filter(
          (e) =>
            (e.properties as Record<string, unknown>).component_name ===
            COMPONENT_NAMES.MONEY_APY_CHART,
        ).length;

        act(() => {
          plot.props.onResponderRelease(createChartGestureEvent(0), {});
        });
        act(() => {
          plot.props.onResponderGrant(createChartGestureEvent(150), {});
        });

        const countAfterSecond = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
        ).filter(
          (e) =>
            (e.properties as Record<string, unknown>).component_name ===
            COMPONENT_NAMES.MONEY_APY_CHART,
        ).length;

        expect(countAfterFirst).toBe(1);
        expect(countAfterSecond).toBe(1);
      });
    });

    describe('Allocation tab', () => {
      beforeEach(() => {
        setupMoneyAllocationApiMock();
      });

      afterEach(() => {
        clearMoneyAllocationApiMocks();
      });

      it('tracks component viewed on allocation tab mount', async () => {
        const { findByTestId, getByTestId } = renderMoneyEarningsView();

        await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
        trackEventSpy.mockClear();

        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));

        await findByTestId(MoneyVaultCompositionChartTestIds.CHART);

        const viewedEvents = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
        );
        const componentViewed = viewedEvents.find(
          (e) =>
            (e.properties as Record<string, unknown>).surface_type ===
              MONEY_SURFACE_TYPES.COMPONENT &&
            (e.properties as Record<string, unknown>).component_name ===
              COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
        );

        expect(componentViewed).toEqual(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_SURFACE_VIEWED.category,
            properties: expect.objectContaining({
              screen_name: SCREEN_NAMES.MONEY_EARNINGS,
              component_name:
                COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
              surface_type: MONEY_SURFACE_TYPES.COMPONENT,
            }),
          }),
        );
      });

      it('tracks button clicked when retrying allocation composition', async () => {
        setupMoneyAllocationApiMock({ compositionStatus: 500 });
        const { findByTestId, getByTestId, getByText } =
          renderMoneyEarningsView();

        await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_ERROR);
        trackEventSpy.mockClear();

        setupMoneyAllocationApiMock();
        fireEvent.press(getByText(strings('money.earnings.allocation_retry')));

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
              properties: expect.objectContaining({
                screen_name: SCREEN_NAMES.MONEY_EARNINGS,
                component_name:
                  COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
                button_type: MONEY_BUTTON_TYPES.TEXT,
                button_intent: MONEY_BUTTON_INTENTS.REFRESH_DATA,
                label_en: strings('money.earnings.allocation_retry', {
                  locale: 'en',
                }),
                label_localized: strings('money.earnings.allocation_retry'),
              }),
            }),
          ),
        );
      });

      it('tracks chart interaction surface clicked only once on composition chart', async () => {
        const { findByTestId, getByTestId } = renderMoneyEarningsView();

        await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART);

        act(() => {
          getByTestId(MoneyVaultCompositionChartTestIds.BAR).props.onLayout({
            nativeEvent: { layout: { width: 342, height: 198 } },
          });
        });
        await waitFor(() =>
          expect(
            getByTestId(
              MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_usdc'),
            ),
          ).toBeOnTheScreen(),
        );

        trackEventSpy.mockClear();
        const touch = createChartGestureEvent(250);

        act(() => {
          getByTestId(
            MoneyVaultCompositionChartTestIds.BAR,
          ).props.onResponderGrant(touch, {});
        });

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
              properties: expect.objectContaining({
                component_name: COMPONENT_NAMES.MONEY_VAULT_COMPOSITION_CHART,
                redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
              }),
            }),
          ),
        );

        const countAfterFirst = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
        ).filter(
          (e) =>
            (e.properties as Record<string, unknown>).component_name ===
            COMPONENT_NAMES.MONEY_VAULT_COMPOSITION_CHART,
        ).length;

        act(() => {
          getByTestId(
            MoneyVaultCompositionChartTestIds.BAR,
          ).props.onResponderRelease(touch, {});
        });
        act(() => {
          getByTestId(
            MoneyVaultCompositionChartTestIds.BAR,
          ).props.onResponderGrant(createChartGestureEvent(100), {});
        });

        const countAfterSecond = findEvent(
          MetaMetricsEvents.MONEY_SURFACE_CLICKED.category,
        ).filter(
          (e) =>
            (e.properties as Record<string, unknown>).component_name ===
            COMPONENT_NAMES.MONEY_VAULT_COMPOSITION_CHART,
        ).length;

        expect(countAfterFirst).toBe(1);
        expect(countAfterSecond).toBe(1);
      });
    });
  });

  describe('APY tab', () => {
    beforeEach(() => {
      setupMoneyAllocationApiMock();
    });

    afterEach(() => {
      clearMoneyAllocationApiMocks();
    });

    it('switches from earnings to APY and allocation panels', async () => {
      const { findByTestId, getByTestId, queryByTestId } =
        renderMoneyEarningsView();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
      ).toBeOnTheScreen();

      fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_PANEL),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
      ).not.toBeOnTheScreen();

      fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));

      expect(
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_PANEL),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_PANEL),
      ).not.toBeOnTheScreen();
    });

    it('opens the APY tab from the APY route parameter', async () => {
      const { findByTestId, queryByTestId } = renderMoneyEarningsView({
        initialParams: { activeTab: 'apy' },
      });

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_PANEL),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
      ).not.toBeOnTheScreen();
    });

    it('shows APY skeletons without skeletonizing static content while loading', async () => {
      let requestedApyUrl = '';
      const historicalApyResponse = withHistoricalApyVaultOverride(
        moneyApyHistoryResponse,
        (vault) => ({
          ...vault,
          daily_apy: [
            {
              boundary_at: '2026-11-25T00:00:00Z',
              status: 'available',
              apy: '0.052',
              unavailable_reason: null,
            },
            {
              boundary_at: '2026-11-26T00:00:00Z',
              status: 'available',
              apy: '0.053',
              unavailable_reason: null,
            },
          ],
        }),
      );
      let resolveHistoricalApy: (
        value: typeof historicalApyResponse,
      ) => void = () => undefined;
      const pendingHistoricalApy = new Promise<typeof historicalApyResponse>(
        (resolve) => {
          resolveHistoricalApy = resolve;
        },
      );
      setupMoneyAllocationApiMock({
        onHistoricalApyRequest: (url) => {
          requestedApyUrl = url;
        },
        historicalApyResponse: pendingHistoricalApy,
      });

      const { findByTestId, getByTestId, getByText, queryByTestId } =
        renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

      await waitFor(() =>
        expect(
          getByTestId(MoneyEarningsViewTestIds.APY_LOADING),
        ).toBeOnTheScreen(),
      );
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_CHART_LOADING),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_SELECTOR),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.earnings.apy_current')),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_HEADER),
      ).toHaveTextContent(strings('money.earnings.apy_average_title'));
      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_DISCLAIMER),
      ).toHaveTextContent(strings('money.earnings.apy_average_disclaimer'));
      expect(
        getByText(strings('money.earnings.apy_period_7d')),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_VALUE_LOADING('7d')),
      ).toBeOnTheScreen();

      await act(async () => {
        resolveHistoricalApy(historicalApyResponse);
      });

      await findByTestId(MoneyEarningsViewTestIds.APY_HERO);

      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_LOADING),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_CHART_LOADING),
      ).not.toBeOnTheScreen();
      expect(getByTestId(MoneyEarningsViewTestIds.APY_CHART)).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_VALUE_LOADING('7d')),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
      ).toHaveTextContent('0.1%');
      expect(requestedApyUrl).toBe(
        'https://money.api.cx.metamask.io/v1/vaults/apy-history?chain_id=143&vault_address=0xb4563bcd3b7764ccbf497f515585f70b6c3ea5ae',
      );
    });

    it('recovers from a failed APY load after retry', async () => {
      const {
        findByTestId,
        getByTestId,
        queryByTestId,
        getHistoricalApyRequestCount,
        observeHistoricalApyRequest,
      } = renderApyWithFailedLoad();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_ERROR),
      ).toBeOnTheScreen();

      await retryApyRequest(getByTestId, observeHistoricalApyRequest);

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_HERO),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_ERROR),
      ).not.toBeOnTheScreen();
      expect(getHistoricalApyRequestCount()).toBe(2);
    });

    it('keeps the APY error visible when retry fails', async () => {
      const {
        findByTestId,
        getByTestId,
        queryByTestId,
        getHistoricalApyRequestCount,
        observeHistoricalApyRequest,
      } = renderApyWithFailedLoad();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_ERROR),
      ).toBeOnTheScreen();

      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await retryApyRequest(getByTestId, observeHistoricalApyRequest, 500);

        await waitFor(() => {
          expect(loggerErrorSpy).toHaveBeenCalledWith(
            expect.any(Error),
            '[ApyTab] Failed to refetch historical vault APYs',
          );
        });

        expect(
          getByTestId(MoneyEarningsViewTestIds.APY_ERROR),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(MoneyEarningsViewTestIds.APY_HERO),
        ).not.toBeOnTheScreen();
        expect(getHistoricalApyRequestCount()).toBe(2);
      } finally {
        loggerErrorSpy.mockRestore();
      }
    });

    it('renders all average APY periods and the disclaimer', async () => {
      const { findByTestId, getByTestId } = renderMoneyEarningsView({
        initialParams: { activeTab: 'apy' },
      });

      await findByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_VALUE('7d'));

      const expectedPeriods = [
        ['7d', 'apy_period_7d', '5.2%', '+0.2%'],
        ['30d', 'apy_period_30d', '5.2%', '+0.2%'],
        ['90d', 'apy_period_90d', '5.1%', '+0.2%'],
        ['180d', 'apy_period_180d', '5%', '+0.2%'],
      ] as const;

      expectedPeriods.forEach(([period, labelKey, averageApy, change]) => {
        const row = getByTestId(
          MoneyEarningsViewTestIds.AVERAGE_APY_ROW(period),
        );
        const rowQueries = within(row);

        expect(
          rowQueries.getByText(strings(`money.earnings.${labelKey}`)),
        ).toBeOnTheScreen();
        expect(
          rowQueries.getByTestId(
            MoneyEarningsViewTestIds.AVERAGE_APY_VALUE(period),
          ),
        ).toHaveTextContent(averageApy);
        expect(
          rowQueries.getByTestId(
            MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE(period),
          ),
        ).toHaveTextContent(change);
      });

      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_HEADER),
      ).toHaveTextContent(strings('money.earnings.apy_average_title'));
      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_DISCLAIMER),
      ).toHaveTextContent(strings('money.earnings.apy_average_disclaimer'));
    });

    it('uses decrease formatting and explicit unavailable values', async () => {
      const historicalApyResponse = withHistoricalApyVaultOverride(
        moneyApyHistoryResponse,
        (vault) => {
          const thirtyDayPeriod = vault.periods['30d'];
          if (thirtyDayPeriod.status !== 'available') {
            throw new Error('Expected available 30-day APY fixture');
          }

          return {
            ...vault,
            periods: {
              ...vault.periods,
              '30d': {
                ...thirtyDayPeriod,
                direction: 'decrease' as const,
                absolute_change: '0.00005',
              },
              '90d': {
                ...vault.periods['90d'],
                status: 'unavailable' as const,
                average_apy: null,
                realized_period_apy: null,
                previous_average_apy: null,
                absolute_change: null,
                relative_change: null,
                direction: null,
                unavailable_reason: 'insufficient period history',
              },
            },
          };
        },
      );

      setupMoneyAllocationApiMock({ historicalApyResponse });

      const { findByTestId, getByTestId, queryByTestId } =
        renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

      await findByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE('30d'));

      const decreaseChange = getByTestId(
        MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE('30d'),
      );
      expect(decreaseChange).toHaveTextContent('-<0.01%');

      const increaseChange = getByTestId(
        MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE('7d'),
      );
      const decreaseColor = StyleSheet.flatten(
        decreaseChange.props.style,
      ).color;
      const increaseColor = StyleSheet.flatten(
        increaseChange.props.style,
      ).color;
      expect(decreaseColor).toBeDefined();
      expect(increaseColor).toBeDefined();
      expect(decreaseColor).not.toBe(increaseColor);

      expect(
        getByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_VALUE('90d')),
      ).toHaveTextContent(strings('money.earnings.unavailable'));
      expect(
        queryByTestId(MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE('90d')),
      ).toBeNull();
    });

    it('changes the selected APY range and visible date range', async () => {
      const { findByTestId, getByTestId, getByText } = renderMoneyEarningsView({
        initialParams: { activeTab: 'apy' },
      });

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_HERO),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1M')).props
          .accessibilityState,
      ).toEqual(expect.objectContaining({ selected: true }));
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1W')).props
          .accessibilityState,
      ).toEqual(expect.objectContaining({ selected: false }));
      expect(getByText('Nov 17 – Nov 26')).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_CHART_AXIS_LABEL(1)),
      ).toHaveTextContent(
        strings('money.earnings.apy_axis_label', { percentage: 4.5 }),
      );

      fireEvent.press(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1W')),
      );

      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1W')).props
          .accessibilityState,
      ).toEqual(expect.objectContaining({ selected: true }));
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1M')).props
          .accessibilityState,
      ).toEqual(expect.objectContaining({ selected: false }));
      expect(getByText('Nov 20 – Nov 26')).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_CHART_AXIS_LABEL(1)),
      ).toHaveTextContent(
        strings('money.earnings.apy_axis_label', { percentage: 4.8 }),
      );
    });

    it('shows an empty state for ranges without APY points and restores the chart when data is available', async () => {
      const historicalApyResponse = withHistoricalApyVaultOverride(
        moneyApyHistoryResponse,
        (vault) => ({
          ...vault,
          daily_apy: vault.daily_apy.map((point, index) =>
            point.status === 'available'
              ? {
                  ...point,
                  apy: index < 3 ? point.apy : '0',
                }
              : point,
          ),
        }),
      );
      setupMoneyAllocationApiMock({ historicalApyResponse });

      const { findByTestId, getByTestId, getByText, queryByTestId } =
        renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_CHART),
      ).toBeOnTheScreen();

      fireEvent.press(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1W')),
      );

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_EMPTY),
      ).toBeOnTheScreen();
      expect(getByText(strings('money.earnings.apy_empty'))).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_SELECTOR),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_CHART),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('1M')),
      );

      expect(
        await findByTestId(MoneyEarningsViewTestIds.APY_CHART),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_EMPTY),
      ).not.toBeOnTheScreen();
    });

    it('shows a past APY point while scrubbing and restores the current APY on release', async () => {
      const { findByTestId, getByTestId, getByText, queryByTestId } =
        renderMoneyEarningsView({
          initialParams: { activeTab: 'apy' },
        });

      await findByTestId(MoneyEarningsViewTestIds.APY_CHART);
      const plot = getByTestId(MoneyEarningsViewTestIds.APY_CHART_PLOT);

      act(() => {
        plot.props.onResponderGrant(createChartGestureEvent(0), {});
      });

      expect(getByText(strings('money.earnings.apy_past'))).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
      ).toHaveTextContent('4.5%');
      expect(getByText('Nov 17')).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER),
      ).not.toBeOnTheScreen();

      act(() => {
        plot.props.onResponderMove(createChartGestureEvent(304), {});
      });

      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
      ).toHaveTextContent('5.4%');
      expect(getByText('Nov 26')).toBeOnTheScreen();

      act(() => {
        plot.props.onResponderRelease(createChartGestureEvent(0), {});
      });

      expect(
        getByText(strings('money.earnings.apy_current')),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
      ).toHaveTextContent('0.1%');
      expect(
        queryByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER),
      ).toBeOnTheScreen();
    });
  });

  describe('Allocation tab', () => {
    beforeEach(() => {
      setupMoneyAllocationApiMock();
    });

    afterEach(() => {
      clearMoneyAllocationApiMocks();
      jest.restoreAllMocks();
    });

    const renderOnAllocationTab = async () => {
      const queries = renderMoneyEarningsView();

      await queries.findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
      fireEvent.press(
        queries.getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION),
      );

      return queries;
    };

    it('renders allocation data after the Allocation tab is selected', async () => {
      let requestedCompositionUrl = '';
      setupMoneyAllocationApiMock({
        onCompositionRequest: (url) => {
          requestedCompositionUrl = url;
        },
      });
      const { findByTestId, findByText, getByTestId, getByText } =
        await renderOnAllocationTab();

      expect(
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).toBeOnTheScreen();
      expect(
        await findByText(
          strings('money.earnings.allocation_details.average_apy_value', {
            value: 5.2,
          }),
        ),
      ).toBeOnTheScreen();

      expect(
        getByTestId(MoneyEarningsViewTestIds.ALLOCATION_PANEL),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
      ).toHaveTextContent('100%');
      expect(
        getByText(
          strings('money.earnings.vault_composition_positions_other', {
            count: 2,
          }),
        ),
      ).toBeOnTheScreen();
      act(() => {
        getByTestId(MoneyVaultCompositionChartTestIds.BAR).props.onLayout({
          nativeEvent: { layout: { width: 342, height: 198 } },
        });
      });
      expect(
        getByTestId(
          MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_usdc'),
        ),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyVaultCompositionChartTestIds.SEGMENT('aave_v3_musd')),
      ).toBeOnTheScreen();

      expect(
        getByTestId(MoneyVaultCompositionMarketsTableTestIds.MARKET_HEADER),
      ).toHaveTextContent(strings('money.earnings.markets'));
      expect(
        getByTestId(MoneyVaultCompositionMarketsTableTestIds.ALLOCATION_HEADER),
      ).toHaveTextContent(strings('money.earnings.allocation'));
      expect(
        getByTestId(MoneyVaultCompositionMarketsTableTestIds.APY_HEADER),
      ).toHaveTextContent(strings('money.earnings.apy'));

      moneyVaultCompositionResponse.components.forEach((component) => {
        const row = getByTestId(
          MoneyVaultCompositionMarketRowTestIds.ROW(component.component_key),
        );
        const rowQueries = within(row);

        expect(
          rowQueries.getByTestId(
            MoneyVaultCompositionMarketRowTestIds.PRIMARY_LABEL(
              component.component_key,
            ),
          ),
        ).toHaveTextContent(
          component.component_key === 'direct_idle_usdc'
            ? 'Cash reserve'
            : 'Aave v3 • Monad',
        );
        expect(
          rowQueries.getByTestId(
            MoneyVaultCompositionMarketRowTestIds.SECONDARY_LABEL(
              component.component_key,
            ),
          ),
        ).toHaveTextContent(
          component.component_key === 'direct_idle_usdc'
            ? 'USDC'
            : 'MetaMask USD',
        );
        expect(
          rowQueries.getByTestId(
            MoneyVaultCompositionMarketRowTestIds.ALLOCATION(
              component.component_key,
            ),
          ),
        ).toHaveTextContent(
          component.component_key === 'direct_idle_usdc' ? '40%' : '60%',
        );
        expect(
          rowQueries.getByTestId(
            MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
          ),
        ).toHaveTextContent(
          component.component_key === 'direct_idle_usdc' ? '—' : '6.2%',
        );
      });

      expect(getByTestId(AllocationDetailsTestIds.HEADER)).toHaveTextContent(
        strings('money.earnings.allocation_details.title'),
      );
      expect(
        getByTestId(AllocationDetailsTestIds.VALUE('average-apy')),
      ).toHaveTextContent(
        strings('money.earnings.allocation_details.average_apy_value', {
          value: 5.2,
        }),
      );
      expect(
        getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
      ).toHaveTextContent(
        strings('money.earnings.allocation_details.incentives_rate_value', {
          value: 1,
        }),
      );
      expect(
        getByTestId(AllocationDetailsTestIds.VALUE('platform-fee')),
      ).toHaveTextContent(
        strings('money.earnings.allocation_details.platform_fee_value', {
          value: 1,
        }),
      );
      expect(
        getByTestId(AllocationDetailsTestIds.VALUE('performance-fee')),
      ).toHaveTextContent(
        strings('money.earnings.allocation_details.performance_fee_value', {
          value: 9.1,
        }),
      );
      expect(
        getByTestId(MoneyEarningsViewTestIds.ALLOCATION_RISKS_DIVIDER),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.earnings.risks_and_disclosures.title')),
      ).toBeOnTheScreen();
      expect(requestedCompositionUrl).toBe(
        'https://money.api.cx.metamask.io/v1/vaults/0xb4563bcd3b7764ccbf497f515585f70b6c3ea5ae/composition?chain_id=143',
      );
    });

    it.each([
      {
        feeKey: 'platform-fee',
        variant: 'platform',
      },
      {
        feeKey: 'performance-fee',
        variant: 'performance',
      },
      {
        feeKey: 'incentives-rate',
        variant: 'incentives',
      },
    ])(
      'opens the $feeKey tooltip sheet on press',
      async ({ feeKey, variant }) => {
        const { findByTestId, getByTestId } = renderMoneyEarningsViewWithRoutes(
          {
            extraRoutes: [
              {
                name: Routes.MONEY.MODALS.ROOT,
                Component: createRouteNameAndParamsProbe(
                  Routes.MONEY.MODALS.ROOT,
                ),
              },
            ],
          },
        );

        await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
        fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));
        await waitFor(() =>
          expect(
            getByTestId(AllocationDetailsTestIds.LABEL(feeKey)),
          ).toBeOnTheScreen(),
        );

        fireEvent.press(getByTestId(AllocationDetailsTestIds.LABEL(feeKey)));

        await expect(
          findRouteParams(findByTestId, Routes.MONEY.MODALS.ROOT),
        ).resolves.toEqual({
          screen: Routes.MONEY.MODALS.TOOLTIP_SHEET,
          params: { variant },
        });
      },
    );

    it('updates the allocation hero while a segment is held and resets it on release', async () => {
      const { findByTestId, getByTestId, getByText } =
        await renderOnAllocationTab();
      await findByTestId(MoneyVaultCompositionChartTestIds.CHART);

      act(() => {
        getByTestId(MoneyVaultCompositionChartTestIds.BAR).props.onLayout({
          nativeEvent: { layout: { width: 342, height: 198 } },
        });
      });
      await waitFor(() =>
        expect(
          getByTestId(
            MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_usdc'),
          ),
        ).toBeOnTheScreen(),
      );
      const touch = createChartGestureEvent(250);

      act(() => {
        getByTestId(
          MoneyVaultCompositionChartTestIds.BAR,
        ).props.onResponderGrant(touch, {});
      });

      expect(
        getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
      ).toHaveTextContent('40%');
      expect(getByText('Cash reserve • USDC')).toBeOnTheScreen();

      act(() => {
        getByTestId(
          MoneyVaultCompositionChartTestIds.BAR,
        ).props.onResponderRelease(touch, {});
      });

      expect(
        getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
      ).toHaveTextContent('100%');
    });

    it('opens the Allocation tab from the allocation route parameter', async () => {
      const { findByTestId, getByTestId, queryByTestId } =
        renderMoneyEarningsView({
          initialParams: { activeTab: 'allocation' },
        });

      expect(
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(
          getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
        ).toHaveTextContent('100%'),
      );
      expect(
        queryByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL),
      ).not.toBeOnTheScreen();
    });

    it('shows allocation loading state before composition data resolves', async () => {
      const reduceMotionSpy = jest
        .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
        .mockResolvedValue(true);
      const {
        findByTestId,
        getAllByTestId,
        getByTestId,
        UNSAFE_getAllByType: getAllByType,
      } = await renderOnAllocationTab();
      const loadingBarSkeleton = getAllByType(Skeleton).find(
        ({ props }) =>
          props.testID === MoneyVaultCompositionChartTestIds.LOADING,
      );

      expect(reduceMotionSpy).toHaveBeenCalled();
      expect(
        getByTestId(MoneyVaultCompositionChartTestIds.LOADING),
      ).toBeOnTheScreen();
      expect(loadingBarSkeleton?.props.autoPlay).toBe(false);
      expect(
        getByTestId(MoneyVaultCompositionHeroTestIds.VALUE_SKELETON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyVaultCompositionHeroTestIds.SUPPORTING_TEXT_SKELETON),
      ).toBeOnTheScreen();
      expect(
        getAllByTestId(MoneyVaultCompositionMarketRowTestIds.LOADING),
      ).toHaveLength(4);
      expect(
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).toBeOnTheScreen();
    });

    it('shows allocation error and recovers after retry', async () => {
      setupMoneyAllocationApiMock({
        compositionStatus: 500,
        historicalApyStatus: 200,
      });
      const { findByTestId, findByText, getByText } =
        await renderOnAllocationTab();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_ERROR),
      ).toBeOnTheScreen();

      setupMoneyAllocationApiMock();
      fireEvent.press(getByText(strings('money.earnings.allocation_retry')));

      expect(
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).toBeOnTheScreen();
      expect(
        await findByText(
          strings('money.earnings.allocation_details.average_apy_value', {
            value: 5.2,
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('shows allocation error when composition returns no data', async () => {
      setupMoneyAllocationApiMock({ compositionResponse: null });
      const { findByTestId, getByText } = await renderOnAllocationTab();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_ERROR),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.earnings.allocation_retry')),
      ).toBeOnTheScreen();
    });

    it('shows an empty state when allocation composition has no components', async () => {
      setupMoneyAllocationApiMock({
        compositionResponse: {
          ...moneyVaultCompositionResponse,
          components: [],
        },
      });
      const { findByTestId, queryByTestId } = await renderOnAllocationTab();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_EMPTY),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).not.toBeOnTheScreen();
    });

    it('shows degraded-data notice with allocation content', async () => {
      setupMoneyAllocationApiMock({
        compositionResponse: {
          ...moneyVaultCompositionResponse,
          data_freshness: 'degraded',
          stale_reason: 'snapshot_lag',
        },
      });
      const { findByTestId, queryByText } = await renderOnAllocationTab();

      expect(
        await findByTestId(MoneyEarningsViewTestIds.ALLOCATION_DEGRADED),
      ).toBeOnTheScreen();
      expect(
        await findByTestId(MoneyVaultCompositionChartTestIds.CHART),
      ).toBeOnTheScreen();
      expect(queryByText('snapshot_lag')).not.toBeOnTheScreen();
    });
  });

  it('returns to Money Home when the back button is pressed', async () => {
    const { findByTestId, getByTestId } =
      renderMoneyEarningsViewWithBackRoute();

    await findByTestId(MoneyEarningsViewTestIds.EARNINGS_PANEL);
    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.BACK_BUTTON));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.MONEY.HOME)),
    ).toBeOnTheScreen();
  });
});
