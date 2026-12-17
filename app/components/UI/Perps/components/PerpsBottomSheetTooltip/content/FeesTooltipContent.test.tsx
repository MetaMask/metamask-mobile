import React from 'react';
import { render } from '@testing-library/react-native';
import { Text, TextColor } from '@metamask/design-system-react-native';
import Svg from 'react-native-svg';
import { strings } from '../../../../../../../locales/i18n';
import { MembershipVipBadgeSelectorsIDs } from '../../../../shared/MembershipVipBadge/MembershipVipBadge';
import { formatFeeRate } from '../../../hooks/usePerpsOrderFees';
import { PerpsFeesTooltipSelectorsIDs } from '../../../Perps.testIds';
import {
  formatPerpsFiat,
  PRICE_RANGES_MINIMAL_VIEW,
} from '../../../utils/formatUtils';
import { formatCurrencyAmount } from '../../../../../Views/ProHub/components/MemberPricingOnTrades/TradeAllowanceRow.utils';
import {
  TRADE_ALLOWANCE_IDS,
  TRADE_ALLOWANCE_KINDS,
} from '../../../../../Views/ProHub/ProHub.constants';
import {
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from '../../../../../Views/ProHub/hooks/useMoneyAccountPlusBenefits';
import { SEAL_PERCENT_ICON_SIZE } from '../../PerpsFeesDisplay/SealPercentIcon';
import FeesTooltipContent from './FeesTooltipContent';

jest.mock(
  '../../../../../Views/ProHub/hooks/useMoneyAccountPlusBenefits',
  () => ({
    ...jest.requireActual(
      '../../../../../Views/ProHub/hooks/useMoneyAccountPlusBenefits',
    ),
    useMoneyAccountPlusBenefits: jest.fn(),
  }),
);

const mockUseMoneyAccountPlusBenefits = jest.mocked(
  useMoneyAccountPlusBenefits,
);

const emptyBenefits = {
  status: MoneyAccountPlusBenefitsStatus.Empty,
  items: [],
  resetsOn: undefined,
  retry: jest.fn(),
  benefitsPaused: false,
  isRefreshing: false,
};

const perpsAllowanceBenefits = (used: number) => ({
  ...emptyBenefits,
  status: MoneyAccountPlusBenefitsStatus.Ready,
  resetsOn: 'Sep 15, 2026',
  items: [
    {
      id: TRADE_ALLOWANCE_IDS.PERPS,
      used,
      allowance: 1000,
      kind: TRADE_ALLOWANCE_KINDS.CURRENCY,
    },
  ],
});

const dollar = (amount: number) =>
  formatPerpsFiat(amount, { ranges: PRICE_RANGES_MINIMAL_VIEW });

jest.mock('../../../../shared/MembershipVipBadge/MembershipVipBadge', () => {
  const actual = jest.requireActual<
    typeof import('../../../../shared/MembershipVipBadge/MembershipVipBadge')
  >('../../../../shared/MembershipVipBadge/MembershipVipBadge');
  const MockReact = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ...actual,
    __esModule: true,
    default: ({ hasProEntitlement }: { hasProEntitlement?: boolean }) =>
      MockReact.createElement(View, {
        testID: hasProEntitlement
          ? actual.MembershipVipBadgeSelectorsIDs.MEMBER_BADGE
          : actual.MembershipVipBadgeSelectorsIDs.VIP_BADGE,
      }),
  };
});

describe('FeesTooltipContent', () => {
  beforeEach(() => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue(emptyBenefits);
  });

  const mockData = {
    metamaskFeeRate: 0.01,
    protocolFeeRate: 0.00045,
    originalMetamaskFeeRate: 0.015,
    feeDiscountPercentage: 25,
    feeDiscountKind: 'vip' as const,
  };

  it('explains the promotional discount without VIP branding', () => {
    const {
      getByLabelText,
      getByText,
      getByTestId,
      queryByTestId,
      queryByText,
    } = render(
      <FeesTooltipContent
        testID="fees-tooltip"
        data={{ ...mockData, feeDiscountKind: 'promotional' }}
      />,
    );

    expect(getByText('25% off the MetaMask fee.')).toBeOnTheScreen();
    expect(
      getByTestId(PerpsFeesTooltipSelectorsIDs.PROMOTIONAL_BANNER_SEAL),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsFeesTooltipSelectorsIDs.PROMOTIONAL_BANNER_SEAL).props
        .accessibilityLabel,
    ).toBeUndefined();
    expect(getByLabelText('was 1.500%')).toBeOnTheScreen();
    expect(
      queryByTestId(MembershipVipBadgeSelectorsIDs.VIP_BADGE),
    ).not.toBeOnTheScreen();
    expect(queryByTestId('vip-discount-icon')).not.toBeOnTheScreen();
    expect(queryByText(/as a VIP/)).not.toBeOnTheScreen();
  });

  it('uses success color for the promotional MetaMask fee', () => {
    const { UNSAFE_getAllByType } = render(
      <FeesTooltipContent
        testID="fees-tooltip"
        data={{ ...mockData, feeDiscountKind: 'promotional' }}
      />,
    );

    const discountedFee = UNSAFE_getAllByType(Text).find(
      (node) => node.props.children === '1.000%',
    );

    expect(discountedFee?.props.color).toBe(TextColor.SuccessDefault);
  });

  it('uses the banner-sized promotional seal', () => {
    const { UNSAFE_getByType } = render(
      <FeesTooltipContent
        testID="fees-tooltip"
        data={{ ...mockData, feeDiscountKind: 'promotional' }}
      />,
    );

    expect(UNSAFE_getByType(Svg).props).toMatchObject({
      width: SEAL_PERCENT_ICON_SIZE.banner,
      height: SEAL_PERCENT_ICON_SIZE.banner,
    });
  });

  it('does not claim VIP eligibility when attribution is unknown', () => {
    const { getByText, queryByTestId } = render(
      <FeesTooltipContent
        testID="fees-tooltip"
        data={{ ...mockData, feeDiscountKind: undefined }}
      />,
    );

    expect(
      getByText("You're saving 25% on the MetaMask fee."),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MembershipVipBadgeSelectorsIDs.VIP_BADGE),
    ).not.toBeOnTheScreen();
  });

  it('displays fee information correctly', () => {
    // Arrange & Act
    const { getByText } = render(
      <FeesTooltipContent testID="fees-tooltip" data={mockData} />,
    );

    // Assert
    expect(getByText('MetaMask fee')).toBeTruthy();
    expect(getByText('Provider fee')).toBeTruthy();
  });

  it('displays discount banner when discount percentage is provided', () => {
    // Arrange & Act
    const { getByText } = render(
      <FeesTooltipContent testID="fees-tooltip" data={mockData} />,
    );

    // Assert
    expect(getByText("You're saving 25% on fees as a VIP.")).toBeTruthy();
  });

  it('does not display discount banner when no discount', () => {
    // Arrange
    const dataWithoutDiscount = {
      metamaskFeeRate: 0.01,
      protocolFeeRate: 0.00045,
    };

    // Act
    const { queryByText } = render(
      <FeesTooltipContent testID="fees-tooltip" data={dataWithoutDiscount} />,
    );

    // Assert
    expect(queryByText(/saving/i)).toBeFalsy();
  });

  it('handles missing discount data gracefully', () => {
    // Arrange & Act
    const { queryByText } = render(
      <FeesTooltipContent testID="fees-tooltip" data={{}} />,
    );

    // Assert
    expect(queryByText(/saving/i)).toBeFalsy();
  });

  it('displays strikethrough original fee when discount applies', () => {
    // Arrange & Act
    const { getByText } = render(
      <FeesTooltipContent testID="fees-tooltip" data={mockData} />,
    );

    // Assert
    expect(getByText('1.500%')).toBeTruthy(); // Original fee with strikethrough
    expect(getByText('1.000%')).toBeTruthy(); // Discounted fee
  });

  it('renders VIP badge in MetaMask fee row when discount is active', () => {
    // Arrange & Act
    const { getByTestId } = render(
      <FeesTooltipContent testID="fees-tooltip" data={mockData} />,
    );

    // Assert
    expect(getByTestId('rewards-vip-badge')).toBeTruthy();
  });

  it('does not render VIP badge when no discount', () => {
    // Arrange
    const dataWithoutDiscount = {
      metamaskFeeRate: 0.01,
      protocolFeeRate: 0.00045,
    };

    // Act
    const { queryByTestId } = render(
      <FeesTooltipContent testID="fees-tooltip" data={dataWithoutDiscount} />,
    );

    // Assert
    expect(queryByTestId('rewards-vip-badge')).toBeFalsy();
  });

  it('renders the full fee without a discount when the discount is 0', () => {
    // Arrange
    const dataWithZeroDiscount = {
      metamaskFeeRate: 0.001,
      protocolFeeRate: 0.00045,
      originalMetamaskFeeRate: 0.001,
      feeDiscountPercentage: 0,
    };

    // Act
    const { getByTestId, getByText, queryByText, queryByTestId } = render(
      <FeesTooltipContent testID="fees-tooltip" data={dataWithZeroDiscount} />,
    );

    // Assert
    // A bare "0" child of a View throws on device: text must be inside <Text>
    expect(getByTestId('fees-tooltip').children).not.toContain('0');
    expect(getByText('0.100%')).toBeOnTheScreen();
    expect(queryByText(/saving/i)).toBeNull();
    expect(queryByTestId('rewards-vip-badge')).toBeNull();
  });

  describe('member fee source', () => {
    const memberData = {
      metamaskFeeRate: 0.005,
      protocolFeeRate: 0.00045,
      originalMetamaskFeeRate: 0.01,
      feeDiscountKind: 'member' as const,
    };

    it('shows Free and the Orange allowance when the MetaMask fee is waived', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(500),
      );
      const { getByText, getAllByText, queryByTestId } = render(
        <FeesTooltipContent
          testID="fees-tooltip"
          data={{
            ...memberData,
            metamaskFeeRate: 0,
            originalMetamaskFeeRate: 0.001,
            protocolFeeRate: 0.000432,
            feeDiscountPercentage: 100,
            metamaskFee: 0,
            protocolFee: 0.22,
            totalFee: 0.22,
            undiscountedTotalFee: 0.72,
          }}
        />,
      );

      expect(
        getByText(
          strings('perps.tooltips.fees.metamask_fee_with_rate', {
            rate: formatFeeRate(0.001),
          }),
        ),
      ).toBeOnTheScreen();
      expect(getByText(strings('perps.tooltips.fees.free'))).toBeOnTheScreen();
      expect(getByText(dollar(0.5))).toBeOnTheScreen();
      expect(getByText(dollar(0.72))).toBeOnTheScreen();
      expect(getAllByText(dollar(0.22))).toHaveLength(2);
      expect(
        getByText(
          strings('perps.tooltips.fees.allowance_remaining', {
            remaining: formatCurrencyAmount(500),
            total: formatCurrencyAmount(1000),
          }),
        ),
      ).toBeOnTheScreen();
      expect(
        getByText(
          strings('perps.tooltips.fees.resets_on', { date: 'Sep 15, 2026' }),
        ),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MembershipVipBadgeSelectorsIDs.MEMBER_BADGE),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MembershipVipBadgeSelectorsIDs.VIP_BADGE),
      ).not.toBeOnTheScreen();
    });

    it('shows a zero dollar MetaMask fee when the member rate is still charged', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(500),
      );
      const { getAllByText, queryByText } = render(
        <FeesTooltipContent
          testID="fees-tooltip"
          data={{
            ...memberData,
            metamaskFee: 0,
            protocolFee: 0,
            totalFee: 0,
            undiscountedTotalFee: 0,
          }}
        />,
      );

      expect(
        queryByText(strings('perps.tooltips.fees.free')),
      ).not.toBeOnTheScreen();
      expect(getAllByText(dollar(0))).toHaveLength(3);
      expect(
        getAllByText(strings('perps.tooltips.fees.metamask_fee')).length,
      ).toBeGreaterThan(0);
    });

    it('hides the struck fee when the original rate is missing', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(500),
      );
      const { getByText, queryByText } = render(
        <FeesTooltipContent
          testID="fees-tooltip"
          data={{
            metamaskFeeRate: 0.005,
            protocolFeeRate: 0.00045,
            feeDiscountKind: 'member',
          }}
        />,
      );

      expect(queryByText('--%')).not.toBeOnTheScreen();
      expect(getByText(formatFeeRate(0.005))).toBeOnTheScreen();
    });

    it('shows the remaining MetaMask fee when the allowance is spent', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(1000),
      );
      const { getByText, queryByText } = render(
        <FeesTooltipContent
          testID="fees-tooltip"
          data={{
            ...memberData,
            metamaskFeeRate: 0.005,
            originalMetamaskFeeRate: 0.015,
            feeDiscountPercentage: 66,
            metamaskFee: 0.5,
            protocolFee: 0.65,
            totalFee: 1.15,
            undiscountedTotalFee: 2.15,
          }}
        />,
      );

      expect(
        getByText(strings('perps.tooltips.fees.metamask_fee')),
      ).toBeOnTheScreen();
      expect(
        queryByText(
          strings('perps.tooltips.fees.metamask_fee_with_rate', {
            rate: formatFeeRate(0.015),
          }),
        ),
      ).not.toBeOnTheScreen();
      expect(
        queryByText(strings('perps.tooltips.fees.free')),
      ).not.toBeOnTheScreen();
      expect(getByText(dollar(1.5))).toBeOnTheScreen();
      expect(getByText(dollar(0.5))).toBeOnTheScreen();
      expect(getByText(dollar(2.15))).toBeOnTheScreen();
      expect(getByText(dollar(1.15))).toBeOnTheScreen();
      expect(
        getByText(
          strings('perps.tooltips.fees.allowance_remaining', {
            remaining: formatCurrencyAmount(0),
            total: formatCurrencyAmount(1000),
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('shows the remaining member fee and allowance without a discount percentage', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(500),
      );
      const { getByText, queryByTestId, queryByText } = render(
        <FeesTooltipContent testID="fees-tooltip" data={memberData} />,
      );

      expect(queryByTestId('rewards-member-badge')).not.toBeOnTheScreen();
      expect(queryByTestId('rewards-vip-badge')).not.toBeOnTheScreen();
      expect(getByText('1.000%')).toBeOnTheScreen();
      expect(getByText('0.500%')).toBeOnTheScreen();
      expect(queryByText(/saving/i)).not.toBeOnTheScreen();
      expect(
        queryByText(strings('perps.tooltips.fees.free')),
      ).not.toBeOnTheScreen();
      expect(
        getByText(strings('perps.tooltips.fees.orange_allowance_left')),
      ).toBeOnTheScreen();
      expect(
        getByText(
          strings('perps.tooltips.fees.allowance_remaining', {
            remaining: formatCurrencyAmount(500),
            total: formatCurrencyAmount(1000),
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('renders the VIP badge for VIP presentation', () => {
      mockUseMoneyAccountPlusBenefits.mockReturnValue(
        perpsAllowanceBenefits(500),
      );
      const { getByTestId, queryByTestId, queryByText } = render(
        <FeesTooltipContent testID="fees-tooltip" data={mockData} />,
      );

      expect(getByTestId('rewards-vip-badge')).toBeOnTheScreen();
      expect(queryByTestId('rewards-member-badge')).not.toBeOnTheScreen();
      expect(
        queryByText(strings('perps.tooltips.fees.orange_allowance_left')),
      ).not.toBeOnTheScreen();
    });
  });

  it('handles undefined data prop', () => {
    // Arrange & Act
    const { getByText } = render(<FeesTooltipContent testID="fees-tooltip" />);

    // Assert
    expect(getByText('MetaMask fee')).toBeTruthy();
    expect(getByText('Provider fee')).toBeTruthy();
  });
});
