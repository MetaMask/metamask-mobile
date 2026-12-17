import React from 'react';
import { Image, Platform, StyleSheet, Switch } from 'react-native';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  AvatarToken,
  AvatarTokenSize,
  BadgeNetwork,
  BadgeWrapper,
  BadgeWrapperPosition,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  SensitiveText,
  Text,
  SensitiveTextLength,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import ManageCardListItem from '../../../components/ManageCardListItem';
import { formatSpendingLimitDisplayValue } from '../../../util/formatSpendingLimitDisplayValue';
import applePayMark from '../../../components/ApplePayUsageSheet/assets/apple-pay-mark.png';

const APPLE_PAY_MARK_ASPECT_RATIO = 170 / 109;

const styles = StyleSheet.create({
  applePayMark: {
    width: 32,
    height: 32 / APPLE_PAY_MARK_ASPECT_RATIO,
  },
});
import { strings } from '../../../../../../../locales/i18n';
import { CardHomeSelectors } from '../CardHome.testIds';
import type { CardHomeActionVisibility } from './CardHomeActionButtonRow';
import { CardType, type CardFundingToken } from '../../../types';
import { getCardTokenDisplay } from '../../../util/getCardTokenDisplay';
import { mapCaipChainIdToChainName } from '../../../util/mapCaipChainIdToChainName';
import { safeFormatChainIdToHex } from '../../../util/safeFormatChainIdToHex';
import { getNetworkImageSource } from '../../../../../../util/networks';
import MoneyBalanceIcon from '../../../../../../images/money-balance.svg';
import {
  CardStatus,
  type CardDetails,
  type CardAccountStatus,
  type CardProviderCapabilities,
} from '../../../../../../core/Engine/controllers/card-controller/provider-types';

function cashbackRateLabel(
  providerId: string | null | undefined,
  cardType: CardType | undefined,
): string {
  if (providerId === 'immersve' || cardType === CardType.METAL) {
    return '3';
  }
  return '1';
}

function showCashbackRow(
  isFullySetUp: boolean,
  hideManageOptions: boolean,
  providerId: string | null | undefined,
  supportsCashback: boolean | undefined,
  verificationStatus: string | null | undefined,
): boolean {
  if (!isFullySetUp || hideManageOptions) {
    return false;
  }
  if (providerId === 'immersve') {
    return true;
  }
  return supportsCashback === true && verificationStatus === 'VERIFIED';
}

interface ManageCardOptionsProps {
  card: CardDetails | null | undefined;
  account: CardAccountStatus | null | undefined;
  capabilities: CardProviderCapabilities | null;
  isMetalCardCheckoutEnabled: boolean;
  /** Remote `cardTravelEnabled` gate. Off hides the travel row. */
  isTravelEnabled?: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasSetupActions: boolean;
  hasAlertOnlyState: boolean;
  hasSetupAlerts: boolean;
  userLocation: string | null;
  isFrozen: boolean;
  isFreezeLoading: boolean;
  isPinLoading: boolean;
  cardDetailsVisible: boolean;
  onViewCardDetails: () => void;
  onViewPin: () => void;
  onSetPin: () => void;
  onToggleFreeze: () => void;
  onManageSpendingLimit: () => void;
  onContactDetails: () => void;
  showDigitalWalletInstructions: boolean;
  onDigitalWalletInstructions: () => void;
  showHowToUseApplePay?: boolean;
  onHowToUseApplePay?: () => void;
  /**
   * Apple Pay is not available for this user's Card region. The "How to use
   * Apple Pay" row is hidden, the digital-wallet row is hidden on iOS (no
   * wallet to set up), and its description names Google Pay only. See
   * `useApplePayUnavailable`.
   */
  applePayUnavailable?: boolean;
  showUnlinkMoneyAccount: boolean;
  onUnlinkMoneyAccount: () => void;
  showRevokeAllowance?: boolean;
  onRevokeAllowance?: () => void;
  fundingAccountName?: string;
  onOrderMetalCard: () => void;
  isSpendingLimitActive: boolean;
  /**
   * When true (authenticated, Limited, supported token), the Manage limit
   * row shows the remaining/total amounts when they are present and the
   * total is greater than zero (including none left).
   */
  showLimitedSpendingAmounts?: boolean;
  /** Blocked cards still show the amounts, without a way to change them. */
  spendingLimitReadOnly?: boolean;
  /** Hides the remaining and total amounts, matching the balance privacy mode. */
  privacyMode?: boolean;
  spendingLimitRemaining?: string;
  spendingLimitTotal?: string;
  spendingLimitSymbol?: string;
  onChangeAsset: () => void;
  /**
   * The asset the card spends from. When present, the Change asset row shows
   * it ("Paying with" / "USDC on Linea") with its token avatar.
   */
  currentFundingToken?: FundingTokenDisplayInput | null;
  hasPriorityTokenBalance: boolean;
  /**
   * Quick-action tiles the Card home row is showing. Each matching row is
   * hidden so the same action does not appear twice. Omitted: rows unchanged.
   */
  hiddenQuickActionRows?: CardHomeActionVisibility;
  onCashback: () => void;
  providerId?: string | null;
  onTravel: () => void;
  onTransactionHistory?: () => void;
  showTransactionHistoryDuringSetup?: boolean;
  /**
   * Render only the spending-limit row. Card home uses this on the Activity
   * tab, and for a blocked card, so the amounts stay visible where the old
   * progress bar was.
   */
  spendingLimitOnly?: boolean;
}

type FundingTokenDisplayInput = Pick<
  CardFundingToken,
  'address' | 'caipChainId' | 'symbol' | 'displaySymbol' | 'isMoneyAccountEntry'
>;

const getFundingTokenLabel = (token: FundingTokenDisplayInput): string => {
  if (token.isMoneyAccountEntry) {
    return strings('card.card_spending_limit.money_account_label');
  }
  return strings('card.card_home.manage_card_options.change_asset_current', {
    symbol: getCardTokenDisplay(token).symbol,
    network: mapCaipChainIdToChainName(token.caipChainId),
  });
};

// Token avatar with a network badge, the same as the asset picker rows
// (AssetSelectionRow): AvatarToken Md (32px), or the 32px Money balance icon.
const FundingTokenAvatar = ({ token }: { token: FundingTokenDisplayInput }) => {
  if (token.isMoneyAccountEntry) {
    return (
      <MoneyBalanceIcon
        width={32}
        height={32}
        name="money-balance"
        testID={CardHomeSelectors.CHANGE_ASSET_TOKEN_AVATAR}
      />
    );
  }
  const { symbol, iconSource } = getCardTokenDisplay(token);
  return (
    <BadgeWrapper
      position={BadgeWrapperPosition.BottomRight}
      badge={
        token.caipChainId ? (
          <BadgeNetwork
            src={getNetworkImageSource({
              chainId: safeFormatChainIdToHex(token.caipChainId),
            })}
          />
        ) : null
      }
      testID={CardHomeSelectors.CHANGE_ASSET_TOKEN_AVATAR}
    >
      <AvatarToken
        name={symbol}
        src={iconSource as { uri?: string } | number}
        size={AvatarTokenSize.Md}
      />
    </BadgeWrapper>
  );
};

// Leading icon for the Manage rows: neutral AvatarIcon Md (32px), per the DS
// rule for icons in tappable list rows. Same size as the token avatar, so
// every row's text lines up.
const RowIcon = ({ name }: { name: IconName }) => (
  <AvatarIcon
    iconName={name}
    severity={AvatarIconSeverity.Neutral}
    size={AvatarIconSize.Md}
  />
);

// Non-interactive "Change" label: the real MMDS secondary small Button inside
// a pointerEvents="none" wrapper, hidden from assistive tech. The whole row is
// the one tap target and speaks the action (it opens the asset picker sheet,
// so no chevron: chevrons are for push navigation).
const ChangePill = () => (
  <Box
    pointerEvents="none"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    testID={CardHomeSelectors.CHANGE_ASSET_PILL}
  >
    <Button variant={ButtonVariant.Secondary} size={ButtonSize.Sm}>
      {strings('card.card_home.manage_card_options.change_asset_action')}
    </Button>
  </Box>
);

const ManageCardOptions = ({
  card,
  account,
  capabilities,
  isMetalCardCheckoutEnabled,
  isTravelEnabled = false,
  isAuthenticated,
  isLoading,
  hasSetupActions,
  hasAlertOnlyState,
  hasSetupAlerts,
  userLocation,
  isFrozen,
  isFreezeLoading,
  isPinLoading,
  cardDetailsVisible,
  onViewCardDetails,
  onViewPin,
  onSetPin,
  onToggleFreeze,
  onManageSpendingLimit,
  onContactDetails,
  showDigitalWalletInstructions,
  onDigitalWalletInstructions,
  showHowToUseApplePay = false,
  onHowToUseApplePay,
  applePayUnavailable = false,
  showUnlinkMoneyAccount,
  onUnlinkMoneyAccount,
  showRevokeAllowance = false,
  onRevokeAllowance,
  fundingAccountName,
  onOrderMetalCard,
  isSpendingLimitActive,
  showLimitedSpendingAmounts = false,
  spendingLimitReadOnly = false,
  privacyMode = false,
  spendingLimitRemaining,
  spendingLimitTotal,
  spendingLimitSymbol,
  onChangeAsset,
  currentFundingToken,
  hasPriorityTokenBalance,
  hiddenQuickActionRows,
  onCashback,
  providerId,
  onTravel,
  onTransactionHistory,
  showTransactionHistoryDuringSetup = false,
  spendingLimitOnly = false,
}: ManageCardOptionsProps) => {
  const tw = useTailwind();

  const isFullySetUp =
    !isLoading &&
    !hasSetupActions &&
    !hasSetupAlerts &&
    isAuthenticated &&
    card;

  const isEligibleForMetalCard =
    isMetalCardCheckoutEnabled &&
    isAuthenticated &&
    userLocation === 'us' &&
    !!account?.shippingAddress &&
    card?.type === CardType.VIRTUAL &&
    isFullySetUp;

  // Providers set hasPin on CardDetails; absent means treat as true.
  const cardHasPin = card?.hasPin !== false;

  // Providers without funding limits (e.g. Immersve) expose manage options as
  // soon as a card exists; balance-gating only applies to funding-limit
  // providers (Baanx), which hide them until the user has a spendable balance.
  const hideManageOptions =
    isAuthenticated &&
    !hasPriorityTokenBalance &&
    (capabilities?.supportsFundingLimits ?? true);

  const spendingLimitRemainingValue = parseFloat(spendingLimitRemaining ?? '');
  const spendingLimitTotalValue = parseFloat(spendingLimitTotal ?? '');
  const hasSpendingLimitAmounts =
    showLimitedSpendingAmounts &&
    Boolean(spendingLimitSymbol) &&
    spendingLimitRemaining != null &&
    spendingLimitRemaining !== '' &&
    Number.isFinite(spendingLimitRemainingValue) &&
    Number.isFinite(spendingLimitTotalValue) &&
    spendingLimitTotalValue > 0;

  const showSpendingLimitDescription = isSpendingLimitActive
    ? 'card.card_home.manage_card_options.manage_spending_limit_description_full'
    : hasSpendingLimitAmounts
      ? 'card.card_home.manage_card_options.manage_spending_limit_description_remaining'
      : 'card.card_home.manage_card_options.manage_spending_limit_description_restricted';

  // Recent activity panel (with its own "See all"). This row only remains for
  // the Immersve setup override, while setup actions are still pending.
  const showTransactionHistory =
    Boolean(onTransactionHistory) &&
    !isLoading &&
    isAuthenticated &&
    Boolean(card) &&
    !hideManageOptions &&
    showTransactionHistoryDuringSetup &&
    !isFullySetUp;

  // Amounts follow the old progress bar: a limited, supported allowance stays
  // visible at a zero balance. The other manage rows still wait for funds.
  const showSpendingLimitRow =
    isAuthenticated &&
    Boolean(capabilities?.supportsFundingLimits) &&
    !isLoading &&
    (!hideManageOptions || showLimitedSpendingAmounts);

  const spendingLimitRow = showSpendingLimitRow ? (
    <ManageCardListItem
      title={strings(
        'card.card_home.manage_card_options.manage_spending_limit',
      )}
      description={
        hasSpendingLimitAmounts ? (
          <SensitiveText
            isHidden={privacyMode}
            length={SensitiveTextLength.Short}
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
          >
            {strings(showSpendingLimitDescription, {
              remaining: formatSpendingLimitDisplayValue(
                spendingLimitRemainingValue,
              ),
              total: formatSpendingLimitDisplayValue(spendingLimitTotalValue),
              symbol: spendingLimitSymbol ?? '',
            })}
          </SensitiveText>
        ) : (
          strings(showSpendingLimitDescription)
        )
      }
      rightIcon={spendingLimitReadOnly ? undefined : IconName.ArrowRight}
      onPress={spendingLimitReadOnly ? undefined : onManageSpendingLimit}
      avatar={<RowIcon name={IconName.Speedometer} />}
      testID={CardHomeSelectors.MANAGE_SPENDING_LIMIT_ITEM}
    />
  ) : null;

  if (spendingLimitOnly) {
    return spendingLimitRow;
  }

  return (
    <>
      <Box style={tw.style((hasSetupActions || hasAlertOnlyState) && 'hidden')}>
        {isFullySetUp &&
          showHowToUseApplePay &&
          Platform.OS === 'ios' &&
          !applePayUnavailable && (
            <ManageCardListItem
              title={strings('card.apple_pay_usage.row_title')}
              avatar={
                <Box className="w-8 items-center">
                  <Image
                    source={applePayMark}
                    resizeMode="contain"
                    accessible={false}
                    style={styles.applePayMark}
                  />
                </Box>
              }
              rightIcon={IconName.ArrowRight}
              onPress={onHowToUseApplePay}
              testID={CardHomeSelectors.APPLE_PAY_USAGE_ITEM}
            />
          )}
        {isEligibleForMetalCard && !hideManageOptions && (
          <ManageCardListItem
            title={strings(
              'card.card_home.manage_card_options.order_metal_card',
            )}
            description={strings(
              'card.card_home.manage_card_options.order_metal_card_description',
            )}
            rightIcon={IconName.ArrowRight}
            onPress={onOrderMetalCard}
            avatar={<RowIcon name={IconName.Card} />}
            testID={CardHomeSelectors.ORDER_METAL_CARD_ITEM}
          />
        )}
        {capabilities?.supportsFundingLimits &&
          !showUnlinkMoneyAccount &&
          isAuthenticated &&
          !isLoading &&
          card && (
            <ManageCardListItem
              // With a funding token: a small "Paying with" label above the
              // token and a "Change" label. Without one: "Select token" and
              // the Card home no-asset copy, with no "Change" label.
              title={strings(
                currentFundingToken
                  ? 'card.card_home.manage_card_options.paying_with'
                  : 'card.card_home.manage_card_options.select_token',
              )}
              titleProps={
                currentFundingToken
                  ? {
                      variant: TextVariant.BodySm,
                      fontWeight: FontWeight.Regular,
                      color: TextColor.TextAlternative,
                    }
                  : undefined
              }
              description={
                currentFundingToken
                  ? getFundingTokenLabel(currentFundingToken)
                  : strings(
                      'card.card_home.warnings.need_delegation.description',
                    )
              }
              descriptionProps={
                currentFundingToken
                  ? {
                      variant: TextVariant.BodyMd,
                      color: TextColor.TextDefault,
                    }
                  : undefined
              }
              avatar={
                currentFundingToken ? (
                  <FundingTokenAvatar token={currentFundingToken} />
                ) : (
                  <RowIcon name={IconName.SwapHorizontal} />
                )
              }
              rightElement={currentFundingToken ? <ChangePill /> : undefined}
              accessibilityLabel={
                currentFundingToken
                  ? strings(
                      'card.card_home.manage_card_options.change_asset_accessibility_label',
                      { asset: getFundingTokenLabel(currentFundingToken) },
                    )
                  : strings('card.card_home.manage_card_options.select_token')
              }
              accessibilityHint={strings(
                currentFundingToken
                  ? 'card.card_home.manage_card_options.change_asset_description'
                  : 'card.card_home.warnings.need_delegation.description',
              )}
              onPress={onChangeAsset}
              testID={CardHomeSelectors.CHANGE_ASSET_BUTTON}
            />
          )}
        {showCashbackRow(
          Boolean(isFullySetUp),
          hideManageOptions,
          providerId,
          capabilities?.supportsCashback,
          account?.verificationStatus,
        ) && (
          <ManageCardListItem
            title={strings('card.card_home.manage_card_options.cashback', {
              // English no longer interpolates a rate. Other locales still do
              // until they are retranslated, so keep supplying the value.
              cashbackPercentage: cashbackRateLabel(providerId, card?.type),
            })}
            description={strings(
              'card.card_home.manage_card_options.cashback_description',
            )}
            rightIcon={IconName.ArrowRight}
            onPress={onCashback}
            avatar={<RowIcon name={IconName.Coin} />}
            testID={CardHomeSelectors.CASHBACK_ITEM}
          />
        )}
        {!hiddenQuickActionRows?.details &&
          isAuthenticated &&
          !isLoading &&
          card &&
          !hideManageOptions && (
            <ManageCardListItem
              title={strings(
                cardDetailsVisible
                  ? 'card.card_home.manage_card_options.hide_card_details'
                  : 'card.card_home.manage_card_options.view_card_details',
              )}
              description={strings(
                'card.card_home.manage_card_options.view_card_details_description',
              )}
              onPress={onViewCardDetails}
              avatar={
                <RowIcon
                  name={cardDetailsVisible ? IconName.EyeSlash : IconName.Eye}
                />
              }
              testID={CardHomeSelectors.VIEW_CARD_DETAILS_BUTTON}
            />
          )}
        {isFullySetUp &&
          !hideManageOptions &&
          showDigitalWalletInstructions &&
          !(applePayUnavailable && Platform.OS === 'ios') && (
            <ManageCardListItem
              title={strings(
                'card.card_home.manage_card_options.add_to_digital_wallet',
              )}
              description={strings(
                applePayUnavailable
                  ? 'card.card_home.manage_card_options.add_to_digital_wallet_description_google_pay'
                  : 'card.card_home.manage_card_options.add_to_digital_wallet_description',
              )}
              rightIcon={IconName.ArrowRight}
              onPress={onDigitalWalletInstructions}
              avatar={<RowIcon name={IconName.Wallet} />}
              testID={CardHomeSelectors.DIGITAL_WALLET_INSTRUCTIONS_ITEM}
            />
          )}
        {!hiddenQuickActionRows?.pin &&
          isAuthenticated &&
          !isLoading &&
          card &&
          capabilities?.supportsPinView &&
          cardHasPin &&
          !hideManageOptions && (
            <ManageCardListItem
              title={strings('card.card_home.manage_card_options.view_pin')}
              description={strings(
                'card.card_home.manage_card_options.view_pin_description',
              )}
              onPress={onViewPin}
              isLoading={isPinLoading}
              avatar={<RowIcon name={IconName.Key} />}
              testID={CardHomeSelectors.VIEW_PIN_BUTTON}
            />
          )}
        {isAuthenticated &&
          !isLoading &&
          card &&
          card.status === CardStatus.ACTIVE &&
          capabilities?.supportsPinSet &&
          cardHasPin &&
          !hideManageOptions && (
            <ManageCardListItem
              title={strings('card.card_home.manage_card_options.set_pin')}
              description={strings(
                'card.card_home.manage_card_options.set_pin_description',
              )}
              onPress={onSetPin}
              avatar={<RowIcon name={IconName.Lock} />}
              testID={CardHomeSelectors.SET_PIN_BUTTON}
            />
          )}
        {!hiddenQuickActionRows?.freeze &&
          isAuthenticated &&
          !isLoading &&
          card?.isFreezable &&
          card?.status !== CardStatus.BLOCKED &&
          !hideManageOptions && (
            <ManageCardListItem
              title={strings(
                isFrozen
                  ? 'card.card_home.manage_card_options.unfreeze_card'
                  : 'card.card_home.manage_card_options.freeze_card',
              )}
              description={strings(
                isFrozen
                  ? 'card.card_home.manage_card_options.unfreeze_card_description'
                  : 'card.card_home.manage_card_options.freeze_card_description',
              )}
              rightElement={
                <Switch
                  value={isFrozen}
                  onValueChange={isFreezeLoading ? undefined : onToggleFreeze}
                  disabled={isFreezeLoading}
                  style={tw.style(Platform.OS === 'ios' ? 'mr-2' : '')}
                  testID={CardHomeSelectors.FREEZE_CARD_TOGGLE}
                />
              }
              avatar={<RowIcon name={IconName.Snowflake} />}
              testID="freeze-card-list-item"
            />
          )}
        {spendingLimitRow}
        {isFullySetUp &&
          capabilities?.supportsContactDetails &&
          !hideManageOptions && (
            <ManageCardListItem
              title={strings(
                'card.card_home.manage_card_options.contact_details',
              )}
              description={strings(
                'card.card_home.manage_card_options.contact_details_description',
              )}
              rightIcon={IconName.ArrowRight}
              onPress={onContactDetails}
              avatar={<RowIcon name={IconName.UserCircle} />}
              testID={CardHomeSelectors.CONTACT_DETAILS_ITEM}
            />
          )}
        {isFullySetUp && showUnlinkMoneyAccount && (
          <ManageCardListItem
            title={strings(
              'card.card_home.manage_card_options.unlink_money_account',
            )}
            description={strings(
              'card.card_home.manage_card_options.unlink_money_account_description',
            )}
            rightIcon={IconName.ArrowRight}
            onPress={onUnlinkMoneyAccount}
            avatar={<RowIcon name={IconName.Logout} />}
            testID={CardHomeSelectors.UNLINK_MONEY_ACCOUNT_ITEM}
          />
        )}
        {isFullySetUp && showRevokeAllowance && onRevokeAllowance && (
          <ManageCardListItem
            title={strings(
              'card.card_home.manage_card_options.unlink_funding_account',
            )}
            description={strings(
              'card.card_home.manage_card_options.unlink_funding_account_description',
              { accountName: fundingAccountName },
            )}
            rightIcon={IconName.ArrowRight}
            onPress={onRevokeAllowance}
            avatar={<RowIcon name={IconName.Logout} />}
            testID={CardHomeSelectors.REVOKE_ALLOWANCE_ITEM}
          />
        )}
      </Box>
      {showTransactionHistory ? (
        <ManageCardListItem
          title={strings('card.transactions.manage_entry_title')}
          description={strings('card.transactions.manage_entry_description')}
          rightIcon={IconName.ArrowRight}
          onPress={onTransactionHistory}
          avatar={<RowIcon name={IconName.Activity} />}
          testID={CardHomeSelectors.TRANSACTION_HISTORY_ITEM}
        />
      ) : null}
      {isTravelEnabled &&
        capabilities?.supportsTravel &&
        isFullySetUp &&
        !hideManageOptions && (
          <ManageCardListItem
            title={strings('card.card_home.manage_card_options.travel_title')}
            description={strings(
              'card.card_home.manage_card_options.travel_description',
            )}
            rightIcon={IconName.ArrowSquareOut}
            onPress={onTravel}
            avatar={<RowIcon name={IconName.Global} />}
            testID={CardHomeSelectors.TRAVEL_ITEM}
          />
        )}
    </>
  );
};

export default ManageCardOptions;
