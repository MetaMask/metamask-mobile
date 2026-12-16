/**
 * Component view tests for HomepageBalanceBreakdown's Perps and Rewards rows.
 * State-driven via Redux and Perps stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { renderPerpsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  perpsTwoExchangeState,
  type PerpsTwoExchangeScenario,
} from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import {
  CLAIMABLE_EARNINGS_SUMMARY,
  CLAIMED_EARNINGS_SUMMARY,
  earningsSummaryFixture,
  REWARDS_MONEY_KEYRING_ID,
  REWARDS_MONEY_PROFILE_ID,
} from '../../../../../../tests/component-view/presets/rewardsMoney';
import {
  moneyAccount,
  withMoneyAccountOverrides,
} from '../../../../../../tests/component-view/presets/moneyAccount';
import { installRewardsMoneyEngine } from '../../../../../../tests/component-view/renderers/rewardsMoney';
import { deepMerge } from '../../../../../../tests/component-view/stateFixture';
import Routes from '../../../../../constants/navigation/Routes';
import { musdAmount } from '../../../../UI/Rewards/components/Money/Tabs/earningsSummarySection';
import type { EarningsSummaryDto } from '../../../../../core/Engine/controllers/rewards-money-controller/types';
import HomepageBalanceBreakdown from './HomepageBalanceBreakdown';
import { HomepageBalanceBreakdownTestIds } from './HomepageBalanceBreakdown.testIds';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';

const ROUTE = 'HomepageBalanceBreakdownProbe';

// The homepage Perps slice reads the version-gated Perps flag, which the
// two-exchange preset leaves unset.
const perpsEnabledOverrides: DeepPartial<RootState> = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          perpsPerpTradingEnabled: { enabled: true, minimumVersion: '0.0.0' },
        },
      },
    },
  },
};

const renderPerpsRow = (scenario: PerpsTwoExchangeScenario) => {
  const { overrides, streamOverrides } = perpsTwoExchangeState(scenario);
  return renderPerpsView(HomepageBalanceBreakdown, ROUTE, {
    overrides: deepMerge(perpsEnabledOverrides, overrides),
    streamOverrides,
  });
};

describe('HomepageBalanceBreakdown Perps row', () => {
  it('shows the Perps subtotal without an allocation percentage while a venue has not reported', async () => {
    renderPerpsRow('lighterDown');

    const row = await screen.findByTestId(
      HomepageBalanceBreakdownTestIds.ROW('perps'),
    );

    expect(row).toHaveAccessibleName(/\$100\.00/);
    expect(
      within(row).getByTestId(HomepageBalanceBreakdownTestIds.VALUE('perps')),
    ).toHaveTextContent('$100.00');
    // A subtotal is displayable, but not a complete allocation percentage.
    expect(
      within(row).queryByTestId(
        HomepageBalanceBreakdownTestIds.PERCENTAGE('perps'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(row).queryByTestId(
        HomepageBalanceBreakdownTestIds.ERROR_WARNING('perps'),
      ),
    ).not.toBeOnTheScreen();
  });

  it('shows the combined total and the allocation percentage when every venue reported', async () => {
    renderPerpsRow('bothFunded');

    const row = await screen.findByTestId(
      HomepageBalanceBreakdownTestIds.ROW('perps'),
    );

    expect(row).toHaveAccessibleName(/\$150\.00/);
    expect(
      within(row).getByTestId(HomepageBalanceBreakdownTestIds.VALUE('perps')),
    ).toHaveTextContent('$150.00');
    expect(
      within(row).getByTestId(
        HomepageBalanceBreakdownTestIds.PERCENTAGE('perps'),
      ),
    ).toBeOnTheScreen();
  });
});

// The Rewards row reads the earnings summary cached for the session profile,
// behind the remote Rewards Money flag. Seed only those pieces: the Rewards
// Money preset's other flags and slices would change the breakdown.
const rewardsOverrides = (summary: EarningsSummaryDto | null) => {
  const { KeyringController } = withMoneyAccountOverrides(moneyAccount(), {
    includeMoneyAccount: false,
  }).engine.backgroundState;
  return {
    rewardsMoney: {
      earningsSummary: {
        [REWARDS_MONEY_PROFILE_ID]: {
          loading: false,
          error: false,
          data: summary,
        },
      },
    },
    engine: {
      backgroundState: {
        AuthenticationController: {
          srpSessionData: {
            [REWARDS_MONEY_KEYRING_ID]: {
              profile: { profileId: REWARDS_MONEY_PROFILE_ID },
            },
          },
        },
        KeyringController,
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            rewardsMoneyControllerEnabled: {
              enabled: true,
              minimumVersion: '1.0.0',
            },
          },
        },
      },
    },
  };
};

const renderRewardsRow = (summary: EarningsSummaryDto | null) => {
  // The row's hook reads the summary again on mount, so serve the same one.
  installRewardsMoneyEngine({ summary });
  const { overrides, streamOverrides } = perpsTwoExchangeState('bothFunded');
  return renderPerpsView(HomepageBalanceBreakdown, ROUTE, {
    overrides: deepMerge(
      deepMerge(perpsEnabledOverrides, overrides),
      rewardsOverrides(summary),
    ),
    streamOverrides,
    extraRoutes: [{ name: Routes.REWARDS_VIEW }],
  });
};

describe('HomepageBalanceBreakdown Rewards row', () => {
  it('shows the claimable amount as the last row', async () => {
    renderRewardsRow(CLAIMABLE_EARNINGS_SUMMARY);

    await waitFor(() =>
      expect(
        screen.getByTestId(HomepageBalanceBreakdownTestIds.REWARDS_VALUE),
      ).toHaveTextContent(musdAmount('5000000')),
    );
    const rows = within(
      screen.getByTestId(HomepageBalanceBreakdownTestIds.ROWS),
    ).getAllByTestId(/^homepage-balance-breakdown-row-/);
    expect(rows[rows.length - 1]).toBe(
      screen.getByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
    );
  });

  it('is hidden when nothing has been earned', async () => {
    renderRewardsRow(earningsSummaryFixture({ lifetimeTotal: '0' }));

    // The Perps row owns the same block, so once it shows the block has rendered.
    await screen.findByTestId(HomepageBalanceBreakdownTestIds.ROW('perps'));

    expect(
      screen.queryByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
    ).not.toBeOnTheScreen();
  });

  it.each([
    ['everything has been claimed', CLAIMED_EARNINGS_SUMMARY],
    [
      'the balance is under the claim minimum',
      earningsSummaryFixture({
        lifetimeTotal: '500000',
        claimable: '500000',
        cashbackClaimable: '500000',
      }),
    ],
    [
      'the balance is only pending',
      earningsSummaryFixture({ lifetimeTotal: '3000000', pending: '3000000' }),
    ],
    [
      'the balance is held',
      earningsSummaryFixture({ lifetimeTotal: '3000000', held: '3000000' }),
    ],
  ])('is hidden when %s', async (_name, summary) => {
    renderRewardsRow(summary);

    await screen.findByTestId(HomepageBalanceBreakdownTestIds.ROW('perps'));

    // The money was already paid out or is not claimable yet: the Money row
    // holds what was claimed, and Rewards does not repeat it.
    expect(
      screen.queryByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
    ).not.toBeOnTheScreen();
  });

  it('is hidden when there is no earnings summary', async () => {
    renderRewardsRow(null);

    await screen.findByTestId(HomepageBalanceBreakdownTestIds.ROW('perps'));

    expect(
      screen.queryByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
    ).not.toBeOnTheScreen();
  });

  it('opens Rewards when the row is pressed', async () => {
    renderRewardsRow(CLAIMABLE_EARNINGS_SUMMARY);
    await waitFor(() =>
      expect(
        screen.getByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(
      screen.getByTestId(HomepageBalanceBreakdownTestIds.REWARDS_ROW),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(`route-${Routes.REWARDS_VIEW}`),
      ).toBeOnTheScreen(),
    );
  });
});
