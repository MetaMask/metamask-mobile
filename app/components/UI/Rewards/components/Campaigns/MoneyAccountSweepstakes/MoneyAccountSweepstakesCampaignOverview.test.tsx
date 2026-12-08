import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import MoneyAccountSweepstakesCampaignOverview, {
  MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS,
} from './MoneyAccountSweepstakesCampaignOverview';
import {
  CampaignType,
  type CampaignDto,
  type MoneyAccountSweepstakesStatsMeDto,
} from '../../../../../../core/Engine/controllers/rewards-controller/types';
import Routes from '../../../../../../constants/navigation/Routes';
import { createMoneyAccountSweepstakesLocalizedText } from './testUtils';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@metamask/design-system-twrnc-preset', () => {
  const tw = (..._args: unknown[]) => ({});
  tw.style = jest.fn(() => ({}));
  return { useTailwind: () => tw };
});

jest.mock('../../../utils/formatUtils', () => ({
  formatNumber: (value: number) => String(value),
  formatUsd: (value: number | null) =>
    value == null ? '—' : `$${value.toFixed(2)}`,
  // Stubbed to a fixed shape so the assertions don't depend on the test
  // machine's locale or timezone.
  formatRewardsTimeOnly: (date: Date) =>
    `T-${date.toISOString().slice(11, 16)}`,
}));

jest.mock('../../../../Money/hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    totalFiatFormatted: '$1,250.00',
    lastKnownTotalFiatFormatted: undefined,
    isBalanceLoading: false,
  })),
}));

jest.mock('../../RewardsErrorBanner', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      onConfirm,
      testID,
    }: {
      onConfirm?: () => void;
      testID?: string;
    }) =>
      ReactActual.createElement(
        View,
        { testID },
        ReactActual.createElement(
          Pressable,
          { testID: `${testID}-retry`, onPress: onConfirm },
          ReactActual.createElement(Text, null, 'Retry'),
        ),
      ),
  };
});

const localizedText = createMoneyAccountSweepstakesLocalizedText();

const campaign: CampaignDto = {
  id: 'mas-campaign-1',
  type: CampaignType.MONEY_ACCOUNT_SWEEPSTAKES,
  name: 'Money Account Sweepstakes',
  startDate: '2025-01-01T00:00:00.000Z',
  endDate: '2099-12-31T23:59:59.999Z',
  termsAndConditions: null,
  excludedRegions: [],
  details: null,
  featured: true,
  showUpcomingDate: false,
  image: {
    lightModeUrl: 'https://example.com/hero.png',
    darkModeUrl: 'https://example.com/hero-dark.png',
  },
};

const stats: MoneyAccountSweepstakesStatsMeDto = {
  entryCount: 2,
  currentBalanceUsd: 250,
  yieldEarnedUsd: 1.5,
  qualifyingDepositsUsd: 40,
  qualifyingThresholdUsd: 100,
  todayStatus: 'not_yet_qualified',
  daysRemaining: 5,
};

describe('MoneyAccountSweepstakesCampaignOverview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses qualifying deposits for the balance display and qualification shortfall', () => {
    const { getByText, queryByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
      />,
    );

    expect(getByText('Qualifying deposits')).toBeOnTheScreen();
    expect(getByText('$40.00')).toBeOnTheScreen();
    expect(queryByText('$250.00')).toBeNull();
    expect(
      getByText("Add $60.00 today to reach $100 and earn today's entry."),
    ).toBeOnTheScreen();
    expect(getByText('Balance')).toBeOnTheScreen();
    expect(getByText('$1,250.00')).toBeOnTheScreen();
  });

  it('shows no qualification message on an unscored day, even with the threshold already covered', () => {
    // Off the campaign's scored set the backend reports `not_scored` and there
    // is no verdict for today. qualifyingDepositsUsd still reports real
    // progress, so deriving a shortfall from it produced "Add $0.00 today".
    const { getByText, queryByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={{
          ...stats,
          qualifyingDepositsUsd: 150,
          qualifyingThresholdUsd: 100,
          todayStatus: 'not_scored',
        }}
      />,
    );

    expect(getByText('$150.00')).toBeOnTheScreen();
    expect(queryByText(/Add \$0/)).toBeNull();
    expect(queryByText(/to earn today's entry/)).toBeNull();
    // Neither a promise nor a warning: no Qualified pill, no forfeit copy.
    expect(queryByText('Qualified')).toBeNull();
    expect(queryByText(localizedText.onTrackDescription)).toBeNull();
    expect(queryByText(localizedText.lostTodayDescription)).toBeNull();
  });

  it('renders stats skeletons while participating stats are loading with no data', () => {
    const { getByTestId, queryByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={null}
        isStatsLoading
      />,
    );

    expect(
      getByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.STATS_LOADING,
      ),
    ).toBeOnTheScreen();
    expect(queryByText('—')).toBeNull();
  });

  it('renders stats error banner with retry when stats fail with no data', () => {
    const onRetryStats = jest.fn();
    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={null}
        hasStatsError
        onRetryStats={onRetryStats}
      />,
    );

    fireEvent.press(
      getByTestId(
        `${MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.STATS_ERROR}-retry`,
      ),
    );

    expect(onRetryStats).toHaveBeenCalledTimes(1);
  });

  it('keeps stale stats visible during a stats refresh', () => {
    const { getByText, queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
        isStatsLoading
      />,
    );

    expect(getByText('$40.00')).toBeOnTheScreen();
    expect(
      queryByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.STATS_LOADING,
      ),
    ).toBeNull();
  });

  it('renders Money Account balance from the Money tab source below qualification', () => {
    const { getByTestId, getByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
      />,
    );

    expect(
      getByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.MONEY_ACCOUNT_BALANCE_ROW,
      ),
    ).toBeOnTheScreen();
    expect(getByText('Balance')).toBeOnTheScreen();
    expect(getByText('$1,250.00')).toBeOnTheScreen();
  });

  it('renders the last-checked row from the backend ingest watermark', () => {
    const { getByTestId, getByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={{ ...stats, dataAsOf: '2026-08-24T09:15:00.000Z' }}
      />,
    );

    expect(
      getByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.LAST_CHECKED_ROW,
      ),
    ).toBeOnTheScreen();
    expect(getByText('T-09:15')).toBeOnTheScreen();
  });

  it.each([
    ['the field is absent (older backend build)', undefined],
    ['the ingest has never run', null],
    ['the timestamp is unparseable', 'not-a-date'],
  ])(
    'hides the last-checked row rather than showing a bogus date when %s',
    (_case, dataAsOf) => {
      const { queryByTestId } = render(
        <MoneyAccountSweepstakesCampaignOverview
          campaign={campaign}
          localizedText={localizedText}
          isParticipating
          stats={{ ...stats, dataAsOf }}
        />,
      );

      expect(
        queryByTestId(
          MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.LAST_CHECKED_ROW,
        ),
      ).toBeNull();
    },
  );

  it('flags the deposit figure as still catching up to a confirmed transaction', () => {
    const { getByTestId, getByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
        isIngestLagging
      />,
    );

    expect(
      getByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.PENDING_INGEST_LABEL,
      ),
    ).toBeOnTheScreen();
    // The figure and its qualification verdict still show — the label qualifies
    // them rather than replacing them with a spinner.
    expect(getByText('$40.00')).toBeOnTheScreen();
    expect(
      getByText("Add $60.00 today to reach $100 and earn today's entry."),
    ).toBeOnTheScreen();
  });

  it('explains the delay in an info sheet rather than inline', () => {
    const { getByTestId, queryByText } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
        isIngestLagging
      />,
    );

    expect(
      queryByText(localizedText.eligibleBalancePendingDescription),
    ).toBeNull();

    fireEvent.press(
      getByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.PENDING_INGEST_INFO_BUTTON,
      ),
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
      {
        title: localizedText.eligibleBalanceTitle,
        description: localizedText.eligibleBalancePendingDescription,
      },
    );
  });

  it('omits the catching-up label when the figures are up to date', () => {
    const { queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignOverview
        campaign={campaign}
        localizedText={localizedText}
        isParticipating
        stats={stats}
      />,
    );

    expect(
      queryByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.PENDING_INGEST_LABEL,
      ),
    ).toBeNull();
    expect(
      queryByTestId(
        MONEY_ACCOUNT_SWEEPSTAKES_CAMPAIGN_OVERVIEW_TEST_IDS.PENDING_INGEST_INFO_BUTTON,
      ),
    ).toBeNull();
  });
});
