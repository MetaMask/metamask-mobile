import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import RewardsHeaderActions, {
  type RewardsHeaderActionsProps,
} from './RewardsHeaderActions';
import { REWARDS_VIEW_SELECTORS } from '../Views/RewardsView.constants';
import { REWARDS_MONEY_DASHBOARD_TEST_IDS } from '../Views/RewardsMoneyDashboard.testIds';

const SHARE_LABEL = 'Share code';

const baseProps = (
  overrides: Partial<RewardsHeaderActionsProps> = {},
): RewardsHeaderActionsProps => ({
  isGlass: false,
  showVipReferee: false,
  onVipRefereePress: jest.fn(),
  showVip: false,
  onVipPress: jest.fn(),
  showShare: true,
  shareLabel: SHARE_LABEL,
  onSharePress: jest.fn(),
  showSettings: true,
  onSettingsPress: jest.fn(),
  ...overrides,
});

const renderActions = (props: RewardsHeaderActionsProps) =>
  renderWithProvider(<RewardsHeaderActions {...props} />);

describe('RewardsHeaderActions', () => {
  it('renders nothing when no action is visible', () => {
    const { queryByTestId, queryByText } = renderActions(
      baseProps({ showShare: false, showSettings: false }),
    );

    expect(
      queryByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON),
    ).toBeNull();
    expect(
      queryByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SHARE_BUTTON),
    ).toBeNull();
    expect(queryByText(SHARE_LABEL)).toBeNull();
  });

  describe('without a VIP icon', () => {
    it('renders the labelled Share pill beside Settings', () => {
      const { getByText, getByTestId } = renderActions(baseProps());

      expect(getByText(SHARE_LABEL)).toBeOnTheScreen();
      expect(
        getByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON),
      ).toBeOnTheScreen();
    });

    it('omits Settings when it is not shown', () => {
      const { getByText, queryByTestId } = renderActions(
        baseProps({ showSettings: false }),
      );

      expect(getByText(SHARE_LABEL)).toBeOnTheScreen();
      expect(
        queryByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON),
      ).toBeNull();
    });

    it('calls onSharePress when the labelled pill is pressed', () => {
      const onSharePress = jest.fn();
      const { getByTestId } = renderActions(baseProps({ onSharePress }));

      fireEvent.press(
        getByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SHARE_BUTTON),
      );

      expect(onSharePress).toHaveBeenCalledTimes(1);
    });
  });

  describe('with a VIP icon', () => {
    it('renders VIP, Share and Settings as one icon-only group', () => {
      const { getByTestId, getByLabelText, queryByText } = renderActions(
        baseProps({ showVip: true }),
      );

      expect(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeOnTheScreen();
      expect(getByLabelText(SHARE_LABEL)).toBeOnTheScreen();
      expect(
        getByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON),
      ).toBeOnTheScreen();
      expect(queryByText(SHARE_LABEL)).toBeNull();
    });

    it('renders the VIP referee icon alongside the VIP icon', () => {
      const { getByTestId } = renderActions(
        baseProps({ showVip: true, showVipReferee: true }),
      );

      expect(
        getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON),
      ).toBeOnTheScreen();
      expect(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeOnTheScreen();
    });

    it('renders a VIP referee icon with no VIP icon, still icon-only', () => {
      const { getByTestId, queryByTestId, queryByText } = renderActions(
        baseProps({ showVipReferee: true }),
      );

      expect(
        getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON),
      ).toBeOnTheScreen();
      expect(queryByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeNull();
      expect(queryByText(SHARE_LABEL)).toBeNull();
    });

    it('calls the matching handler for each VIP icon', () => {
      const onVipPress = jest.fn();
      const onVipRefereePress = jest.fn();
      const { getByTestId } = renderActions(
        baseProps({
          showVip: true,
          showVipReferee: true,
          onVipPress,
          onVipRefereePress,
        }),
      );

      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON));
      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON));

      expect(onVipPress).toHaveBeenCalledTimes(1);
      expect(onVipRefereePress).toHaveBeenCalledTimes(1);
    });

    it('omits Share from the group when it is not shown', () => {
      const { queryByTestId, queryByLabelText } = renderActions(
        baseProps({ showVip: true, showShare: false }),
      );

      expect(queryByLabelText(SHARE_LABEL)).toBeNull();
      expect(
        queryByTestId(REWARDS_MONEY_DASHBOARD_TEST_IDS.SHARE_BUTTON),
      ).toBeNull();
    });

    it('still renders the group on the glass header', () => {
      const { getByTestId } = renderActions(
        baseProps({ isGlass: true, showVip: true }),
      );

      expect(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeOnTheScreen();
    });
  });
});
