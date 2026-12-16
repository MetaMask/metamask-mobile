import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { makeMutable } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import WalletHeaderCompact, {
  type WalletHeaderCompactProps,
} from './WalletHeaderCompact';
import { WalletViewSelectorsIDs } from '../../WalletView.testIds';
import { useAccountsMenuAttention } from '../../../../hooks/useAccountsMenuAttention';
import { useRewardsEarningsStatus } from '../../../../UI/Rewards/hooks/useRewardsEarningsStatus';
import { strings } from '../../../../../../locales/i18n';

jest.mock('../../../../hooks/useAccountsMenuAttention', () => ({
  useAccountsMenuAttention: jest.fn(() => false),
}));

jest.mock('../../../../UI/Rewards/hooks/useRewardsEarningsStatus');

const rewardsStatus = (showClaimIndicator: boolean) => ({
  showClaimIndicator,
  claimableBaseUnits: showClaimIndicator ? '2000000' : undefined,
});

const defaultProps: WalletHeaderCompactProps = {
  accountAddress: '0x1234567890123456789012345678901234567890',
  avatarAccountType:
    'JazzIcon' as WalletHeaderCompactProps['avatarAccountType'],
  displayName: 'Account 1',
  handleRewardsPress: jest.fn(),
  handleAccountHubPress: jest.fn(),
  useSearchHeaderLayout: false,
  showSearchPastePill: false,
  handleSearchPastePress: jest.fn(),
  touchAreaSlop: { top: 8, bottom: 8, left: 8, right: 8 },
  scrollY: makeMutable(0),
  titleSectionHeight: makeMutable(0),
};

describe('WalletHeaderCompact', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAccountsMenuAttention).mockReturnValue(false);
    jest.mocked(useRewardsEarningsStatus).mockReturnValue(rewardsStatus(false));
  });

  it('shows no dot on the rewards button when there is nothing to claim', () => {
    const { queryByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    expect(
      queryByTestId(WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON_BADGE),
    ).not.toBeOnTheScreen();
  });

  it('shows a dot on the rewards button when Rewards shows Claim', () => {
    jest.mocked(useRewardsEarningsStatus).mockReturnValue(rewardsStatus(true));

    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    expect(
      getByTestId(WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON_BADGE),
    ).toBeOnTheScreen();
    fireEvent.press(getByTestId(WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON));
    expect(defaultProps.handleRewardsPress).toHaveBeenCalledTimes(1);
  });

  it('renders the rewards button without a search button by default', () => {
    const { getByRole, getByTestId, queryByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    const rewardsButton = getByTestId(
      WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON,
    );
    expect(rewardsButton).toBeOnTheScreen();
    expect(
      getByRole('button', {
        name: strings('wallet.rewards_accessibility_label'),
      }),
    ).toBe(rewardsButton);
    expect(
      queryByTestId(WalletViewSelectorsIDs.WALLET_SEARCH_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('renders a search button when a search handler is provided', () => {
    const handleSearchPress = jest.fn();

    const { getByRole, getByTestId } = renderWithProvider(
      <WalletHeaderCompact
        {...defaultProps}
        handleSearchPress={handleSearchPress}
      />,
    );

    const searchButton = getByTestId(
      WalletViewSelectorsIDs.WALLET_SEARCH_BUTTON,
    );
    expect(
      getByRole('button', {
        name: strings('wallet.search_accessibility_label'),
      }),
    ).toBe(searchButton);

    fireEvent.press(searchButton);

    expect(handleSearchPress).toHaveBeenCalledTimes(1);
  });

  it('opens the homepage search field when the search header is enabled', () => {
    const handleSearchPress = jest.fn();

    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact
        {...defaultProps}
        useSearchHeaderLayout
        handleSearchPress={handleSearchPress}
      />,
    );

    fireEvent.press(getByTestId(WalletViewSelectorsIDs.HOMEPAGE_SEARCH_BUTTON));

    expect(handleSearchPress).toHaveBeenCalledTimes(1);
  });

  it('opens the account hub from the collapsed header title', () => {
    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    fireEvent.press(
      getByTestId(WalletViewSelectorsIDs.WALLET_HEADER_ACCOUNT_NAME_BUTTON),
    );

    expect(defaultProps.handleAccountHubPress).toHaveBeenCalledTimes(1);
  });

  it('exposes the account picker id on the avatar', () => {
    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    expect(getByTestId(WalletViewSelectorsIDs.ACCOUNT_ICON)).toBeOnTheScreen();
  });

  it('calls handleAccountHubPress when the avatar is pressed', () => {
    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    fireEvent.press(
      getByTestId(WalletViewSelectorsIDs.WALLET_ACCOUNT_HUB_BUTTON),
    );

    expect(defaultProps.handleAccountHubPress).toHaveBeenCalledTimes(1);
  });

  it('shows the avatar badge when there is Accounts menu attention', () => {
    jest.mocked(useAccountsMenuAttention).mockReturnValue(true);

    const { getByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    expect(
      getByTestId(WalletViewSelectorsIDs.WALLET_ACCOUNT_HUB_BUTTON_BADGE),
    ).toBeOnTheScreen();
  });

  it('hides the avatar badge when there is no Accounts menu attention', () => {
    const { queryByTestId } = renderWithProvider(
      <WalletHeaderCompact {...defaultProps} />,
    );

    expect(
      queryByTestId(WalletViewSelectorsIDs.WALLET_ACCOUNT_HUB_BUTTON_BADGE),
    ).toBeNull();
  });
});
