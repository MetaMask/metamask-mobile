import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { strings } from '../../../../../../../locales/i18n';
import ManageCardOptions from './ManageCardOptions';
import type { CardHomeActionVisibility } from './CardHomeActionButtonRow';
import { CardHomeSelectors } from '../CardHome.testIds';
import { CardType } from '../../../types';
import {
  CardStatus,
  type CardDetails,
  type CardProviderCapabilities,
} from '../../../../../../core/Engine/controllers/card-controller/provider-types';

jest.mock('../../../components/ManageCardListItem', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return (props: {
    testID?: string;
    title?: string;
    description?: React.ReactNode;
    avatar?: React.ReactNode;
    rightElement?: React.ReactNode;
    accessibilityLabel?: string;
    accessibilityHint?: string;
    onPress?: () => void;
  }) => (
    <>
      <Pressable
        testID={props.testID}
        onPress={props.onPress}
        accessibilityLabel={props.accessibilityLabel}
        accessibilityHint={props.accessibilityHint}
      >
        <Text>{props.title}</Text>
      </Pressable>
      {props.avatar}
      {typeof props.description === 'string' ? (
        <Text>{props.description}</Text>
      ) : (
        props.description
      )}
      {props.rightElement}
    </>
  );
});

const CARD: CardDetails = {
  id: 'card-1',
  status: CardStatus.ACTIVE,
  type: CardType.VIRTUAL,
  lastFour: '1234',
  isFreezable: true,
};

const buildCapabilities = (
  overrides: Partial<CardProviderCapabilities>,
): CardProviderCapabilities =>
  ({
    supportsFundingLimits: true,
    supportsPinView: false,
    supportsPinSet: false,
    supportsCashback: false,
    supportsSensitiveDetailsView: false,
    supportsTravel: true,
    supportsContactDetails: false,
    ...overrides,
  }) as CardProviderCapabilities;

interface RenderOverrides {
  card?: CardDetails | null;
  isFrozen?: boolean;
  hasSetupActions?: boolean;
  hasAlertOnlyState?: boolean;
  hasSetupAlerts?: boolean;
  showUnlinkMoneyAccount?: boolean;
  showRevokeAllowance?: boolean;
  onRevokeAllowance?: () => void;
  fundingAccountName?: string;
  onTransactionHistory?: () => void;
  showTransactionHistoryDuringSetup?: boolean;
  hasPriorityTokenBalance?: boolean;
  cardDetailsVisible?: boolean;
}

const renderComponent = (
  capabilities: CardProviderCapabilities,
  overrides: {
    card?: CardDetails;
    isFrozen?: boolean;
    hasSetupActions?: boolean;
    hasSetupAlerts?: boolean;
    cardDetailsVisible?: boolean;
    showUnlinkMoneyAccount?: boolean;
    showRevokeAllowance?: boolean;
    onRevokeAllowance?: () => void;
    fundingAccountName?: string;
    onTransactionHistory?: () => void;
    showTransactionHistoryDuringSetup?: boolean;
    hasPriorityTokenBalance?: boolean;
    isTravelEnabled?: boolean;
    hasAlertOnlyState?: boolean;
    isAuthenticated?: boolean;
    showHowToUseApplePay?: boolean;
    providerId?: string;
    account?: { verificationStatus: string | null };
    showDigitalWalletInstructions?: boolean;
    applePayUnavailable?: boolean;
    hiddenQuickActionRows?: CardHomeActionVisibility;
    spendingLimitReadOnly?: boolean;
    spendingLimitOnly?: boolean;
    privacyMode?: boolean;
    isSpendingLimitActive?: boolean;
    showLimitedSpendingAmounts?: boolean;
    spendingLimitRemaining?: string;
    spendingLimitTotal?: string;
    spendingLimitSymbol?: string;
    onManageSpendingLimit?: () => void;
    onChangeAsset?: () => void;
    currentFundingToken?: React.ComponentProps<
      typeof ManageCardOptions
    >['currentFundingToken'];
  } = {},
) =>
  render(
    <ManageCardOptions
      card={overrides.card === undefined ? CARD : overrides.card}
      account={
        (overrides.account ?? { verificationStatus: 'VERIFIED' }) as never
      }
      capabilities={capabilities}
      isMetalCardCheckoutEnabled={false}
      isAuthenticated={overrides.isAuthenticated ?? true}
      isLoading={false}
      hasSetupActions={overrides.hasSetupActions ?? false}
      hasAlertOnlyState={overrides.hasAlertOnlyState ?? false}
      hasSetupAlerts={overrides.hasSetupAlerts ?? false}
      userLocation="gb"
      isFrozen={overrides.isFrozen ?? false}
      isFreezeLoading={false}
      isPinLoading={false}
      cardDetailsVisible={overrides.cardDetailsVisible ?? false}
      onViewCardDetails={jest.fn()}
      onViewPin={jest.fn()}
      onSetPin={jest.fn()}
      onToggleFreeze={jest.fn()}
      onManageSpendingLimit={overrides.onManageSpendingLimit ?? jest.fn()}
      spendingLimitReadOnly={overrides.spendingLimitReadOnly}
      spendingLimitOnly={overrides.spendingLimitOnly}
      privacyMode={overrides.privacyMode}
      isSpendingLimitActive={overrides.isSpendingLimitActive ?? true}
      showLimitedSpendingAmounts={overrides.showLimitedSpendingAmounts}
      spendingLimitRemaining={overrides.spendingLimitRemaining}
      spendingLimitTotal={overrides.spendingLimitTotal}
      spendingLimitSymbol={overrides.spendingLimitSymbol}
      onContactDetails={jest.fn()}
      showDigitalWalletInstructions={
        overrides.showDigitalWalletInstructions ?? false
      }
      onDigitalWalletInstructions={jest.fn()}
      showHowToUseApplePay={overrides.showHowToUseApplePay}
      applePayUnavailable={overrides.applePayUnavailable}
      showUnlinkMoneyAccount={overrides.showUnlinkMoneyAccount ?? false}
      onUnlinkMoneyAccount={jest.fn()}
      showRevokeAllowance={overrides.showRevokeAllowance ?? false}
      onRevokeAllowance={overrides.onRevokeAllowance}
      fundingAccountName={overrides.fundingAccountName}
      onOrderMetalCard={jest.fn()}
      onChangeAsset={overrides.onChangeAsset ?? jest.fn()}
      currentFundingToken={overrides.currentFundingToken}
      hasPriorityTokenBalance={overrides.hasPriorityTokenBalance ?? true}
      isTravelEnabled={overrides.isTravelEnabled ?? true}
      hiddenQuickActionRows={overrides.hiddenQuickActionRows}
      onCashback={jest.fn()}
      providerId={overrides.providerId}
      onTravel={jest.fn()}
      onTransactionHistory={overrides.onTransactionHistory}
      showTransactionHistoryDuringSetup={
        overrides.showTransactionHistoryDuringSetup
      }
    />,
  );

describe('ManageCardOptions contact details gating', () => {
  it('shows contact details when supported and the card is fully set up', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({
        supportsFundingLimits: false,
        supportsContactDetails: true,
      }),
    );

    expect(
      getByTestId(CardHomeSelectors.CONTACT_DETAILS_ITEM),
    ).toBeOnTheScreen();
  });

  it('hides contact details when the provider does not support them', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
    );

    expect(queryByTestId(CardHomeSelectors.CONTACT_DETAILS_ITEM)).toBeNull();
  });

  it.each([
    { hasSetupActions: true, hasSetupAlerts: false },
    { hasSetupActions: false, hasSetupAlerts: true },
  ])('hides contact details while card setup is incomplete', (setupState) => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({
        supportsFundingLimits: false,
        supportsContactDetails: true,
      }),
      {
        hasSetupActions: setupState.hasSetupActions,
        hasSetupAlerts: setupState.hasSetupAlerts,
      },
    );

    expect(queryByTestId(CardHomeSelectors.CONTACT_DETAILS_ITEM)).toBeNull();
  });
});

describe('ManageCardOptions funding-limit gating', () => {
  it('shows a blocked card spending limit without opening the limit screen', () => {
    const onManageSpendingLimit = jest.fn();
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      {
        spendingLimitReadOnly: true,
        spendingLimitOnly: true,
        onManageSpendingLimit,
      },
    );

    fireEvent.press(getByTestId(CardHomeSelectors.MANAGE_SPENDING_LIMIT_ITEM));
    expect(onManageSpendingLimit).not.toHaveBeenCalled();
  });

  describe('spending limit amounts', () => {
    const amountProps = {
      isSpendingLimitActive: false,
      showLimitedSpendingAmounts: true,
      spendingLimitRemaining: '40',
      spendingLimitTotal: '100',
      spendingLimitSymbol: 'USDC',
      spendingLimitOnly: true,
    };
    const amounts = () =>
      strings(
        'card.card_home.manage_card_options.manage_spending_limit_description_remaining',
        { remaining: '40', total: '100', symbol: 'USDC' },
      );

    it('shows the amounts outside privacy mode', () => {
      const { getByText } = renderComponent(
        buildCapabilities({ supportsFundingLimits: true }),
        amountProps,
      );

      expect(getByText(amounts())).toBeOnTheScreen();
    });

    it('masks the amounts in privacy mode', () => {
      const { getByText, queryByText } = renderComponent(
        buildCapabilities({ supportsFundingLimits: true }),
        { ...amountProps, privacyMode: true },
      );

      expect(queryByText(amounts())).toBeNull();
      expect(getByText('••••••')).toBeOnTheScreen();
    });
  });

  it('shows change asset and manage spending limit when supportsFundingLimits is true', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
    );

    expect(
      getByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(CardHomeSelectors.MANAGE_SPENDING_LIMIT_ITEM),
    ).toBeOnTheScreen();
  });

  it('hides change asset and manage spending limit when supportsFundingLimits is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
    );

    expect(queryByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON)).toBeNull();
    expect(
      queryByTestId(CardHomeSelectors.MANAGE_SPENDING_LIMIT_ITEM),
    ).toBeNull();
  });

  it('hides change asset when the Money Account unlink action is available', () => {
    const { queryByTestId, getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { showUnlinkMoneyAccount: true },
    );

    expect(queryByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON)).toBeNull();
    expect(
      getByTestId(CardHomeSelectors.UNLINK_MONEY_ACCOUNT_ITEM),
    ).toBeOnTheScreen();
    expect(
      getByTestId(CardHomeSelectors.MANAGE_SPENDING_LIMIT_ITEM),
    ).toBeOnTheScreen();
  });

  it('shows revoke allowance when showRevokeAllowance is true', () => {
    const onRevokeAllowance = jest.fn();
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      {
        showRevokeAllowance: true,
        onRevokeAllowance,
        fundingAccountName: 'Account 1',
      },
    );

    expect(
      getByTestId(CardHomeSelectors.REVOKE_ALLOWANCE_ITEM),
    ).toBeOnTheScreen();
    expect(
      getByTestId(CardHomeSelectors.REVOKE_ALLOWANCE_ITEM),
    ).toHaveTextContent('Unlink card');
  });

  it('hides revoke allowance when showRevokeAllowance is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
    );

    expect(queryByTestId(CardHomeSelectors.REVOKE_ALLOWANCE_ITEM)).toBeNull();
  });
});

describe('ManageCardOptions travel gating', () => {
  it('shows the travel option when supportsTravel is true', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsTravel: true }),
    );

    expect(getByTestId(CardHomeSelectors.TRAVEL_ITEM)).toBeOnTheScreen();
  });

  it('hides the travel option when supportsTravel is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsTravel: false }),
    );

    expect(queryByTestId(CardHomeSelectors.TRAVEL_ITEM)).toBeNull();
  });

  it('hides the travel option when the travel flag is off', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsTravel: true }),
      { isTravelEnabled: false },
    );

    expect(queryByTestId(CardHomeSelectors.TRAVEL_ITEM)).toBeNull();
  });
});

describe('ManageCardOptions digital wallet instructions gating', () => {
  it('shows digital wallet instructions for a fully set up card when enabled', () => {
    const { getByTestId } = render(
      <ManageCardOptions
        card={CARD}
        account={{ verificationStatus: 'VERIFIED' } as never}
        capabilities={buildCapabilities({ supportsFundingLimits: false })}
        isMetalCardCheckoutEnabled={false}
        isAuthenticated
        isLoading={false}
        hasSetupActions={false}
        hasAlertOnlyState={false}
        hasSetupAlerts={false}
        userLocation="international"
        isFrozen={false}
        isFreezeLoading={false}
        isPinLoading={false}
        cardDetailsVisible={false}
        onViewCardDetails={jest.fn()}
        onViewPin={jest.fn()}
        onSetPin={jest.fn()}
        onToggleFreeze={jest.fn()}
        onManageSpendingLimit={jest.fn()}
        showDigitalWalletInstructions
        onDigitalWalletInstructions={jest.fn()}
        onContactDetails={jest.fn()}
        showUnlinkMoneyAccount={false}
        onUnlinkMoneyAccount={jest.fn()}
        onOrderMetalCard={jest.fn()}
        isSpendingLimitActive
        onChangeAsset={jest.fn()}
        hasPriorityTokenBalance={false}
        onCashback={jest.fn()}
        onTravel={jest.fn()}
      />,
    );

    expect(
      getByTestId(CardHomeSelectors.DIGITAL_WALLET_INSTRUCTIONS_ITEM),
    ).toBeOnTheScreen();
  });

  it('hides digital wallet instructions when the Card Home gate is disabled', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
    );

    expect(
      queryByTestId(CardHomeSelectors.DIGITAL_WALLET_INSTRUCTIONS_ITEM),
    ).not.toBeOnTheScreen();
  });

  it('shows How to use Apple Pay first when the card is on every device', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', writable: true });
    const onHowToUseApplePay = jest.fn();
    const { getByTestId, toJSON } = render(
      <ManageCardOptions
        card={CARD}
        account={{ verificationStatus: 'VERIFIED' } as never}
        capabilities={buildCapabilities({ supportsFundingLimits: true })}
        isMetalCardCheckoutEnabled={false}
        isAuthenticated
        isLoading={false}
        hasSetupActions={false}
        hasAlertOnlyState={false}
        hasSetupAlerts={false}
        userLocation="international"
        isFrozen={false}
        isFreezeLoading={false}
        isPinLoading={false}
        cardDetailsVisible={false}
        onViewCardDetails={jest.fn()}
        onViewPin={jest.fn()}
        onSetPin={jest.fn()}
        onToggleFreeze={jest.fn()}
        onManageSpendingLimit={jest.fn()}
        showDigitalWalletInstructions={false}
        onDigitalWalletInstructions={jest.fn()}
        showHowToUseApplePay
        onHowToUseApplePay={onHowToUseApplePay}
        onContactDetails={jest.fn()}
        showUnlinkMoneyAccount={false}
        onUnlinkMoneyAccount={jest.fn()}
        onOrderMetalCard={jest.fn()}
        isSpendingLimitActive
        onChangeAsset={jest.fn()}
        hasPriorityTokenBalance={false}
        onCashback={jest.fn()}
        onTravel={jest.fn()}
      />,
    );

    const rendered = JSON.stringify(toJSON());
    expect(
      rendered.indexOf(CardHomeSelectors.APPLE_PAY_USAGE_ITEM),
    ).toBeLessThan(rendered.indexOf(CardHomeSelectors.CHANGE_ASSET_BUTTON));
    fireEvent.press(getByTestId(CardHomeSelectors.APPLE_PAY_USAGE_ITEM));
    expect(onHowToUseApplePay).toHaveBeenCalledTimes(1);
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it('hides how to use Apple Wallet when the card is not in the wallet', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', writable: true });

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { showHowToUseApplePay: false },
    );

    expect(queryByTestId(CardHomeSelectors.APPLE_PAY_USAGE_ITEM)).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it('hides how to use Apple Wallet on Android', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', writable: true });

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { showHowToUseApplePay: true },
    );

    expect(queryByTestId(CardHomeSelectors.APPLE_PAY_USAGE_ITEM)).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it.each([
    ['setup is still in progress', { hasSetupActions: true }],
    ['the user is unauthenticated', { isAuthenticated: false }],
  ])('hides how to use Apple Wallet when %s', (_label, overrides) => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', writable: true });

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { showHowToUseApplePay: true, ...overrides },
    );

    expect(queryByTestId(CardHomeSelectors.APPLE_PAY_USAGE_ITEM)).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it('keeps the Apple Pay or Google Pay description by default', () => {
    const { getByText, queryByText } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      { showDigitalWalletInstructions: true },
    );

    expect(getByText('Set up Apple Pay or Google Pay')).toBeOnTheScreen();
    expect(queryByText('Set up Google Pay')).toBeNull();
  });

  it('shows the Google Pay-only description on Android when Apple Pay is unavailable', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', writable: true });

    const { getByText, queryByText } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      { showDigitalWalletInstructions: true, applePayUnavailable: true },
    );

    expect(getByText('Set up Google Pay')).toBeOnTheScreen();
    expect(queryByText('Set up Apple Pay or Google Pay')).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it('hides the digital wallet row on iOS when Apple Pay is unavailable', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', writable: true });

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      { showDigitalWalletInstructions: true, applePayUnavailable: true },
    );

    expect(
      queryByTestId(CardHomeSelectors.DIGITAL_WALLET_INSTRUCTIONS_ITEM),
    ).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });

  it('hides the How to use Apple Pay row when Apple Pay is unavailable', () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', writable: true });

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { showHowToUseApplePay: true, applePayUnavailable: true },
    );

    expect(queryByTestId(CardHomeSelectors.APPLE_PAY_USAGE_ITEM)).toBeNull();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatform,
      writable: true,
    });
  });
});

describe('ManageCardOptions view/hide card details label', () => {
  it('shows "View card details" when details are not visible', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsSensitiveDetailsView: true }),
      { cardDetailsVisible: false },
    );

    expect(
      getByTestId(CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON),
    ).toHaveTextContent('View card details');
  });

  it('shows "Hide card details" when details are visible', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsSensitiveDetailsView: true }),
      { cardDetailsVisible: true },
    );

    expect(
      getByTestId(CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON),
    ).toHaveTextContent('Hide card details');
  });
});

describe('ManageCardOptions set PIN gating', () => {
  it('shows set PIN when supportsPinSet is true and card is ACTIVE', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsPinSet: true }),
    );

    expect(getByTestId(CardHomeSelectors.SET_PIN_BUTTON)).toBeOnTheScreen();
  });

  it('shows set PIN when hasPin is true', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsPinSet: true }),
      { card: { ...CARD, hasPin: true } },
    );

    expect(getByTestId(CardHomeSelectors.SET_PIN_BUTTON)).toBeOnTheScreen();
  });

  it('hides set PIN when hasPin is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinSet: true }),
      { card: { ...CARD, hasPin: false } },
    );

    expect(queryByTestId(CardHomeSelectors.SET_PIN_BUTTON)).toBeNull();
  });

  it('hides set PIN when supportsPinSet is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinSet: false }),
    );

    expect(queryByTestId(CardHomeSelectors.SET_PIN_BUTTON)).toBeNull();
  });

  it('hides set PIN when the card is not ACTIVE', () => {
    const frozenCard = { ...CARD, status: CardStatus.FROZEN };
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinSet: true }),
      { card: frozenCard, isFrozen: true },
    );

    expect(queryByTestId(CardHomeSelectors.SET_PIN_BUTTON)).toBeNull();
  });
});

describe('ManageCardOptions view PIN gating', () => {
  it('hides view PIN when hasPin is false', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
      { card: { ...CARD, hasPin: false } },
    );

    expect(queryByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeNull();
  });

  it('shows view PIN when hasPin is true', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
      { card: { ...CARD, hasPin: true } },
    );

    expect(getByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeOnTheScreen();
  });

  it('shows view PIN when hasPin is absent', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
    );

    expect(getByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeOnTheScreen();
  });
});

describe('ManageCardOptions quick-action row seam', () => {
  it('hides the View details, View PIN and Freeze rows when the quick-action row covers them', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
      { hiddenQuickActionRows: { details: true, pin: true, freeze: true } },
    );

    expect(
      queryByTestId(CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON),
    ).toBeNull();
    expect(queryByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeNull();
    // The freeze row mock drops the toggle's rightElement, so assert the row.
    expect(queryByTestId('freeze-card-list-item')).toBeNull();
  });

  it('hides only the rows whose tile is showing', () => {
    const { getByTestId, queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
      { hiddenQuickActionRows: { details: true, pin: true, freeze: false } },
    );

    expect(
      queryByTestId(CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON),
    ).toBeNull();
    expect(queryByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeNull();
    expect(getByTestId('freeze-card-list-item')).toBeOnTheScreen();
  });

  it('keeps the rows when the quick-action row is not showing them', () => {
    const { getByTestId, queryByTestId } = renderComponent(
      buildCapabilities({ supportsPinView: true }),
      { hiddenQuickActionRows: { details: false, pin: false, freeze: false } },
    );

    expect(
      getByTestId(CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON),
    ).toBeOnTheScreen();
    expect(getByTestId(CardHomeSelectors.VIEW_PIN_BUTTON)).toBeOnTheScreen();
    // The toggle testID is not exposed by the row mock; assert the row.
    expect(queryByTestId('freeze-card-list-item')).toBeOnTheScreen();
  });
});

describe('ManageCardOptions transaction history gating', () => {
  it('hides transaction history when fully set up because history lives in the Activity segment', () => {
    const onTransactionHistory = jest.fn();

    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      { onTransactionHistory },
    );

    expect(
      queryByTestId(CardHomeSelectors.TRANSACTION_HISTORY_ITEM),
    ).toBeNull();
  });

  it('hides transaction history during setup without the Immersve override', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      {
        hasSetupActions: true,
        onTransactionHistory: jest.fn(),
      },
    );

    expect(
      queryByTestId(CardHomeSelectors.TRANSACTION_HISTORY_ITEM),
    ).toBeNull();
  });

  it('shows transaction history during setup when the Immersve override is enabled', () => {
    const onTransactionHistory = jest.fn();

    const { getByTestId, queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false, supportsTravel: true }),
      {
        hasSetupActions: true,
        showTransactionHistoryDuringSetup: true,
        onTransactionHistory,
      },
    );

    expect(
      getByTestId(CardHomeSelectors.TRANSACTION_HISTORY_ITEM),
    ).toBeOnTheScreen();
    // Travel stays gated behind full setup; only history escapes enable_card.
    expect(queryByTestId(CardHomeSelectors.TRAVEL_ITEM)).toBeNull();
  });

  it('invokes onTransactionHistory when the setup override entry is pressed', () => {
    const onTransactionHistory = jest.fn();

    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      {
        hasSetupActions: true,
        showTransactionHistoryDuringSetup: true,
        onTransactionHistory,
      },
    );

    fireEvent.press(getByTestId(CardHomeSelectors.TRANSACTION_HISTORY_ITEM));

    expect(onTransactionHistory).toHaveBeenCalledTimes(1);
  });

  it('hides transaction history when no destination callback is provided', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: false }),
      { showTransactionHistoryDuringSetup: true, hasSetupActions: true },
    );

    expect(
      queryByTestId(CardHomeSelectors.TRANSACTION_HISTORY_ITEM),
    ).toBeNull();
  });

  it('shows mUSD Back for Immersve without a Baanx verified status', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({
        supportsCashback: false,
        supportsFundingLimits: false,
      }),
      {
        providerId: 'immersve',
        account: { verificationStatus: null },
      },
    );

    expect(getByTestId(CardHomeSelectors.CASHBACK_ITEM)).toBeOnTheScreen();
  });

  it('shows 1% for a verified virtual card', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({
        supportsCashback: true,
        supportsFundingLimits: false,
      }),
      { providerId: 'baanx', account: { verificationStatus: 'VERIFIED' } },
    );

    expect(getByTestId(CardHomeSelectors.CASHBACK_ITEM)).toHaveTextContent(
      strings('card.card_home.manage_card_options.cashback', {
        cashbackPercentage: '1',
      }),
    );
  });

  it('shows 3% for a metal card', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({
        supportsCashback: true,
        supportsFundingLimits: false,
      }),
      {
        providerId: 'baanx',
        card: { ...CARD, type: CardType.METAL },
        account: { verificationStatus: 'VERIFIED' },
      },
    );

    expect(getByTestId(CardHomeSelectors.CASHBACK_ITEM)).toHaveTextContent(
      strings('card.card_home.manage_card_options.cashback', {
        cashbackPercentage: '3',
      }),
    );
  });

  it('hides cashback for an unverified Baanx account', () => {
    const { queryByTestId } = renderComponent(
      buildCapabilities({
        supportsCashback: true,
        supportsFundingLimits: false,
      }),
      { providerId: 'baanx', account: { verificationStatus: null } },
    );

    expect(queryByTestId(CardHomeSelectors.CASHBACK_ITEM)).toBeNull();
  });
});

describe('ManageCardOptions change asset row', () => {
  const USDC_ON_LINEA = {
    address: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff',
    caipChainId: 'eip155:59144' as const,
    symbol: 'USDC',
    displaySymbol: 'USDC',
    isMoneyAccountEntry: false,
  };

  it('shows the funding token with a Paying with label and token avatar', () => {
    const { getByText, getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { currentFundingToken: USDC_ON_LINEA },
    );

    expect(
      getByText(strings('card.card_home.manage_card_options.paying_with')),
    ).toBeOnTheScreen();
    expect(getByText('USDC on Linea')).toBeOnTheScreen();
    expect(
      getByTestId(CardHomeSelectors.CHANGE_ASSET_TOKEN_AVATAR),
    ).toBeOnTheScreen();
  });

  it('shows the Money account label when the card spends from it', () => {
    const { getByText } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      {
        currentFundingToken: { ...USDC_ON_LINEA, isMoneyAccountEntry: true },
      },
    );

    expect(
      getByText(strings('card.card_spending_limit.money_account_label')),
    ).toBeOnTheScreen();
  });

  it('asks the user to select a token, with no Change label, without a funding token', () => {
    const { getByText, getByTestId, queryByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
    );

    expect(
      getByText(strings('card.card_home.manage_card_options.select_token')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('card.card_home.warnings.need_delegation.description')),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(CardHomeSelectors.CHANGE_ASSET_TOKEN_AVATAR),
    ).toBeNull();
    expect(
      queryByTestId(CardHomeSelectors.CHANGE_ASSET_PILL, {
        includeHiddenElements: true,
      }),
    ).toBeNull();

    const row = getByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON);
    expect(row.props.accessibilityLabel).toBe(
      strings('card.card_home.manage_card_options.select_token'),
    );
    expect(row.props.accessibilityHint).toBe(
      strings('card.card_home.warnings.need_delegation.description'),
    );
  });

  it('opens the asset picker from the row, with a non-interactive Change label', () => {
    const onChangeAsset = jest.fn();
    const { getByTestId, getByText } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { currentFundingToken: USDC_ON_LINEA, onChangeAsset },
    );

    // The label is hidden from screen readers; the row carries the action.
    const pill = getByTestId(CardHomeSelectors.CHANGE_ASSET_PILL, {
      includeHiddenElements: true,
    });
    expect(pill.props.onPress).toBeUndefined();
    expect(pill.props.pointerEvents).toBe('none');
    expect(pill.props.accessibilityElementsHidden).toBe(true);
    expect(
      getByText(
        strings('card.card_home.manage_card_options.change_asset_action'),
        { includeHiddenElements: true },
      ),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON));

    expect(onChangeAsset).toHaveBeenCalledTimes(1);
  });

  it('gives the row a spoken label and hint that name the action', () => {
    const { getByTestId } = renderComponent(
      buildCapabilities({ supportsFundingLimits: true }),
      { currentFundingToken: USDC_ON_LINEA },
    );

    const row = getByTestId(CardHomeSelectors.CHANGE_ASSET_BUTTON);
    expect(row.props.accessibilityLabel).toBe(
      strings(
        'card.card_home.manage_card_options.change_asset_accessibility_label',
        { asset: 'USDC on Linea' },
      ),
    );
    expect(row.props.accessibilityHint).toBe(
      strings('card.card_home.manage_card_options.change_asset_description'),
    );
  });
});
