import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { Skeleton, TextColor } from '@metamask/design-system-react-native';
import type {
  ApyHistoryAvailablePeriod,
  ApyHistoryPeriod,
  ApyHistoryResponse,
  ApyHistoryUnavailablePeriod,
  VaultCompositionResponse,
} from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { moneyVaultCompositionResponse } from '../../../../__fixtures__/moneyVaultComposition';
import {
  COMPONENT_NAMES,
  MONEY_TOOLTIP_NAMES,
  MONEY_TOOLTIP_TYPES,
} from '../../../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../../../hooks/useMoneyAnalytics';
import AllocationDetails from './AllocationDetails';
import { AllocationDetailsTestIds } from './AllocationDetails.testIds';

const mockNavigate = jest.fn();
const mockTrackTooltipClicked = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
}));

jest.mock('../../../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

const createAvailablePeriod = (
  averageApy: string,
): ApyHistoryAvailablePeriod => ({
  status: 'available',
  start_timestamp: '2026-10-27T00:00:00Z',
  end_timestamp: '2026-11-26T00:00:00Z',
  previous_start_timestamp: '2026-09-27T00:00:00Z',
  previous_end_timestamp: '2026-10-27T00:00:00Z',
  average_apy: averageApy,
  realized_period_apy: averageApy,
  previous_average_apy: null,
  absolute_change: null,
  relative_change: null,
  direction: null,
  unavailable_reason: null,
});

const createUnavailablePeriod = (): ApyHistoryUnavailablePeriod => ({
  status: 'unavailable',
  start_timestamp: '2026-10-27T00:00:00Z',
  end_timestamp: '2026-11-26T00:00:00Z',
  previous_start_timestamp: '2026-09-27T00:00:00Z',
  previous_end_timestamp: '2026-10-27T00:00:00Z',
  average_apy: null,
  realized_period_apy: null,
  previous_average_apy: null,
  absolute_change: null,
  relative_change: null,
  direction: null,
  unavailable_reason: 'insufficient period history',
});

const createResponse = (
  averageApy: string | null,
  status: 'available' | 'unavailable' = 'available',
): ApyHistoryResponse => {
  const period: ApyHistoryPeriod =
    status === 'available' && averageApy !== null
      ? createAvailablePeriod(averageApy)
      : createUnavailablePeriod();

  return {
    chain_id: 143,
    vaults: [
      {
        vault_key: 'money',
        vault_address: '0x0000000000000000000000000000000000000000',
        daily_apy: [],
        periods: {
          '7d': period,
          '30d': period,
          '90d': period,
          '180d': period,
        },
      },
    ],
  };
};

const renderAllocationDetails = (
  props: React.ComponentProps<typeof AllocationDetails> = {},
): ReturnType<typeof renderWithProvider> =>
  renderWithProvider(
    <AllocationDetails
      composition={moneyVaultCompositionResponse}
      historicalApyData={createResponse('0.05234')}
      {...props}
    />,
  );

describe('AllocationDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useMoneyAnalytics).mockReturnValue({
      trackTooltipClicked: mockTrackTooltipClicked,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
  });

  it('renders a loading placeholder for the 30-day average APY', () => {
    const { getByTestId, getByText, queryByText } = renderAllocationDetails({
      historicalApyData: undefined,
      isApyLoading: true,
    });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('average-apy')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.earnings.allocation_details.average_apy')),
    ).toBeOnTheScreen();
    expect(
      queryByText(strings('money.earnings.unavailable')),
    ).not.toBeOnTheScreen();
  });

  it('disables the loading skeleton animation when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderAllocationDetails({
      animationsEnabled: false,
      historicalApyData: undefined,
      isApyLoading: true,
    });

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
    ]);
  });

  it('renders detail rows in the specified order', () => {
    const { getAllByTestId, getByTestId } = renderAllocationDetails();

    expect(
      getAllByTestId(/money-allocation-details-label-/).map(
        (row) => row.props.testID,
      ),
    ).toEqual([
      AllocationDetailsTestIds.LABEL('vault'),
      AllocationDetailsTestIds.LABEL('base-asset'),
      AllocationDetailsTestIds.LABEL('average-apy'),
      AllocationDetailsTestIds.LABEL('incentives-rate'),
      AllocationDetailsTestIds.LABEL('platform-fee'),
      AllocationDetailsTestIds.LABEL('performance-fee'),
      AllocationDetailsTestIds.LABEL('lockup-period'),
      AllocationDetailsTestIds.LABEL('managed-by'),
      AllocationDetailsTestIds.LABEL('monitored-by'),
    ]);

    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('vault')),
    ).toHaveTextContent(strings('money.earnings.allocation_details.vault'));
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('vault')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.vault_value'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('base-asset')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.base_asset'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('base-asset')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.base_asset_value'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toHaveTextContent('1%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('platform-fee')),
    ).toHaveTextContent('1%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('performance-fee')),
    ).toHaveTextContent('9.1%');
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('average-apy')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('lockup-period')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.lockup_period'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('managed-by')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.managed_by'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('monitored-by')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.monitored_by'),
    );
  });

  it('renders a positive 30-day average APY with success color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails();
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy_value', {
        value: 5.2,
      }),
    );
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.SuccessDefault);
  });

  it('renders zero APY as a dash with default color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails({ historicalApyData: createResponse('0') });
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy_zero'),
    );
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('renders unavailable APY with default color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails({
        historicalApyData: createResponse(null, 'unavailable'),
      });
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(strings('money.earnings.unavailable'));
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('formats a signed incentives rate as a percentage', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      yield_breakdown: {
        status: 'available',
        unavailable_reason: null,
        window_start: '2026-11-19T00:00:00Z',
        window_end: '2026-11-26T00:00:00Z',
        headline_net_rate: '0.0412',
        organic_net_rate: '0.0312',
        incentives_residual_rate: '-0.01234',
        organic_snapshots_in_window: 7,
      },
    };

    const { getByTestId } = renderAllocationDetails({ composition });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toHaveTextContent('-1.2%');
  });

  it('shows unavailable when incentives data is unavailable', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      yield_breakdown: {
        status: 'unavailable',
        unavailable_reason: 'insufficient_snapshots',
        window_start: null,
        window_end: null,
        headline_net_rate: null,
        organic_net_rate: null,
        incentives_residual_rate: null,
        organic_snapshots_in_window: 3,
      },
    };

    const { getByTestId } = renderAllocationDetails({ composition });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toHaveTextContent(strings('money.earnings.unavailable'));
  });

  it('converts platform and performance fees to user-facing percentages', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      fees: {
        platform_fee_bps: 50,
        performance_fee_bps: 1111,
      },
    };

    const { getByTestId } = renderAllocationDetails({ composition });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('platform-fee')),
    ).toHaveTextContent('0.5%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('performance-fee')),
    ).toHaveTextContent('10%');
  });

  it('renders zero incentives and fees as zero percent', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      fees: {
        platform_fee_bps: 0,
        performance_fee_bps: 0,
      },
      yield_breakdown: {
        status: 'available',
        unavailable_reason: null,
        window_start: '2026-11-19T00:00:00Z',
        window_end: '2026-11-26T00:00:00Z',
        headline_net_rate: '0.0412',
        organic_net_rate: '0.0312',
        incentives_residual_rate: '0',
        organic_snapshots_in_window: 7,
      },
    };

    const { getByTestId } = renderAllocationDetails({ composition });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toHaveTextContent('0%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('platform-fee')),
    ).toHaveTextContent('0%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('performance-fee')),
    ).toHaveTextContent('0%');
  });

  it('renders composition rate skeletons while composition data loads', () => {
    const { getByTestId, UNSAFE_getAllByType: getAllByType } =
      renderAllocationDetails({ isCompositionLoading: true });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toBeOnTheScreen();
    expect(getAllByType(Skeleton)).toHaveLength(3);
  });

  it.each([
    {
      feeKey: 'platform-fee',
      tooltipName: MONEY_TOOLTIP_NAMES.VAULT_PLATFORM_FEE,
    },
    {
      feeKey: 'performance-fee',
      tooltipName: MONEY_TOOLTIP_NAMES.VAULT_PERFORMANCE_FEE,
    },
  ])('tracks the $feeKey tooltip press', ({ feeKey, tooltipName }) => {
    const { getByTestId } = renderAllocationDetails();

    fireEvent.press(getByTestId(AllocationDetailsTestIds.LABEL(feeKey)));

    expect(mockTrackTooltipClicked).toHaveBeenCalledWith({
      tooltip_name: tooltipName,
      tooltip_type: MONEY_TOOLTIP_TYPES.INFO,
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
    });
  });
});
