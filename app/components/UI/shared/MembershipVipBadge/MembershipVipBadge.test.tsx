import React from 'react';
import { render } from '@testing-library/react-native';
import MembershipVipBadge, {
  MembershipMemberBadge,
} from './MembershipVipBadge';

const mockUseVipTier = jest.fn();
jest.mock('../../Rewards/hooks/useVipTier', () => ({
  useVipTier: () => mockUseVipTier(),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string, params?: Record<string, unknown>) => {
    if (key === 'rewards.vip.badge_label' && params) {
      return `Mock VIP ${params.tier}`;
    }
    return key;
  }),
}));

describe('MembershipVipBadge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders vip badge when tier is 1', () => {
    mockUseVipTier.mockReturnValue(1);

    const { getByTestId } = render(<MembershipVipBadge />);

    expect(getByTestId('rewards-vip-badge')).toHaveTextContent('Mock VIP 1');
  });

  it('renders member badge instead of vip badge when hasProEntitlement is true and a vip tier is set', () => {
    mockUseVipTier.mockReturnValue(2);

    const { getByTestId, queryByTestId } = render(
      <MembershipVipBadge hasProEntitlement />,
    );

    const badge = getByTestId('rewards-member-badge');
    expect(badge).toHaveProp('accessible', true);
    expect(badge).toHaveProp('accessibilityRole', 'image');
    expect(badge).toHaveProp('accessibilityLabel', 'Orange');
    expect(queryByTestId('rewards-vip-badge')).toBeNull();
  });

  it('renders member badge when hasProEntitlement is true and vip tier is null', () => {
    mockUseVipTier.mockReturnValue(null);

    const { getByTestId, queryByTestId } = render(
      <MembershipVipBadge hasProEntitlement />,
    );

    const badge = getByTestId('rewards-member-badge');
    expect(badge).toHaveProp('accessible', true);
    expect(badge).toHaveProp('accessibilityRole', 'image');
    expect(badge).toHaveProp('accessibilityLabel', 'Orange');
    expect(queryByTestId('rewards-vip-badge')).toBeNull();
  });

  it('renders nothing when hasProEntitlement is omitted and vip tier is null', () => {
    mockUseVipTier.mockReturnValue(null);

    const { queryByTestId } = render(<MembershipVipBadge />);

    expect(queryByTestId('rewards-vip-badge')).toBeNull();
    expect(queryByTestId('rewards-member-badge')).toBeNull();
  });

  it('renders nothing when hasProEntitlement is false and vip tier is null', () => {
    mockUseVipTier.mockReturnValue(null);

    const { queryByTestId } = render(
      <MembershipVipBadge hasProEntitlement={false} />,
    );

    expect(queryByTestId('rewards-vip-badge')).toBeNull();
    expect(queryByTestId('rewards-member-badge')).toBeNull();
  });

  it('renders nothing when vip tier is 0 and hasProEntitlement is omitted', () => {
    mockUseVipTier.mockReturnValue(0);

    const { queryByTestId } = render(<MembershipVipBadge />);

    expect(queryByTestId('rewards-vip-badge')).toBeNull();
    expect(queryByTestId('rewards-member-badge')).toBeNull();
  });

  it('renders the Orange badge directly via MembershipMemberBadge without calling useVipTier', () => {
    const { getByTestId } = render(
      <MembershipMemberBadge testID="custom-member-badge" />,
    );

    const badge = getByTestId('custom-member-badge');
    expect(badge).toHaveProp('accessible', true);
    expect(badge).toHaveProp('accessibilityRole', 'image');
    expect(badge).toHaveProp('accessibilityLabel', 'Orange');
    expect(mockUseVipTier).not.toHaveBeenCalled();
  });
});
