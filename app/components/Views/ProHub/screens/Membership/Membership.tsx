import React, { useCallback, useEffect, useMemo } from 'react';
import {
  AccessibilityInfo,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SectionDivider,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
  FontWeight,
} from '@metamask/design-system-react-native';
import { PAYMENT_TYPES } from '@metamask/subscription-controller';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  selectMoneyAccountPlusPricing,
  selectMoneyAccountPlusSubscription,
} from '../../../../../selectors/subscriptionController';
import { useOpenMembershipInvoices } from '../../hooks/useOpenMembershipInvoices';
import { useResumeMembership } from '../../hooks/useResumeMembership';
import {
  getMembershipManageAction,
  hasPositiveEarnings,
  MembershipManageAction,
} from '../../ProHub.utils';
import { useProHubTotalEarnings } from '../../hooks/useProHubTotalEarnings';
import MoneyLogo from '../../../../../images/money-logo.svg';
import { MembershipTestIds } from './Membership.testIds';
import {
  getMembershipDetails,
  getRenewalRowLabelKey,
} from './Membership.utils';
import HeaderBaseGlass from '../../../../../component-library/components-temp/HeaderBaseGlass';
import { useProHubDeviceProfile } from '../../hooks/useProHubDeviceProfile';
import useMoneyPremiumVaultRate from '../../../../UI/Money/hooks/useMoneyPremiumVaultRate';
import { MOCK_PRO_HUB_STATS } from '../../ProHub.constants';
import ResumeMembershipSheet from '../../components/ResumeMembershipSheet';

/** Shown when the premium vault rate is not in the cache yet. */
const MISSING_PREMIUM_APY = '—';
/** Cashback stays fixed until the membership API exposes the rate. */
const RESUME_CASHBACK_RATE = `${MOCK_PRO_HUB_STATS.musdBackRate}%`;

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SectionHeadingProps {
  children: string;
  testID?: string;
}

const SectionHeading = ({ children, testID }: SectionHeadingProps) => (
  <Text
    variant={TextVariant.HeadingMd}
    color={TextColor.TextDefault}
    accessibilityRole="header"
    testID={testID}
    className="mb-3"
  >
    {children}
  </Text>
);

interface InfoRowProps {
  label: string;
  value: string;
  valueColor?: TextColor;
  accessory?: React.ReactNode;
  testID?: string;
}

const InfoRow = ({
  label,
  value,
  valueColor = TextColor.TextDefault,
  accessory,
  testID,
}: InfoRowProps) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    justifyContent={BoxJustifyContent.Between}
    testID={testID}
    className="py-4"
  >
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      fontWeight={FontWeight.Medium}
    >
      {label}
    </Text>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="gap-x-3"
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={valueColor}
      >
        {value}
      </Text>
      {accessory}
    </Box>
  </Box>
);

interface ManageRowProps {
  label: string;
  description?: string;
  descriptionTestID?: string;
  onPress?: () => void;
  testID?: string;
  isDisabled?: boolean;
  isBusy?: boolean;
}

const ManageRow = ({
  label,
  description,
  descriptionTestID,
  onPress,
  testID,
  isDisabled,
  isBusy,
}: ManageRowProps): React.JSX.Element => {
  const isInactive = Boolean(isDisabled) || !onPress;
  // A busy row is temporarily disabled. Only a row that cannot be pressed
  // shows the lock.
  const showsLock = isInactive && !isBusy;

  return (
    <TouchableOpacity
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{
        disabled: isInactive,
        busy: Boolean(isBusy),
      }}
      disabled={isInactive}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        className="gap-3 py-4"
      >
        <Box className="flex-1 gap-1">
          <Text
            variant={TextVariant.BodyMd}
            color={isInactive ? TextColor.TextMuted : TextColor.TextDefault}
            fontWeight={FontWeight.Medium}
          >
            {label}
          </Text>
          {description ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextMuted}
              testID={descriptionTestID}
            >
              {description}
            </Text>
          ) : null}
        </Box>
        <Icon
          name={showsLock ? IconName.Lock : IconName.ArrowRight}
          size={IconSize.Md}
          color={isInactive ? IconColor.IconMuted : IconColor.IconDefault}
        />
      </Box>
    </TouchableOpacity>
  );
};

interface MembershipActionRowProps {
  action: MembershipManageAction;
  isResuming: boolean;
  onResume: () => void;
  onCancel: () => void;
}

const MembershipActionRow = ({
  action,
  isResuming,
  onResume,
  onCancel,
}: MembershipActionRowProps) => {
  if (action === MembershipManageAction.Resume) {
    return (
      <ManageRow
        label={strings('pro_hub.membership.resume_membership')}
        onPress={onResume}
        testID={MembershipTestIds.RESUME_MEMBERSHIP_ROW}
        isDisabled={isResuming}
        isBusy={isResuming}
      />
    );
  }

  if (
    action === MembershipManageAction.Cancel ||
    action === MembershipManageAction.CancelBlocked
  ) {
    const isBlocked = action === MembershipManageAction.CancelBlocked;

    return (
      <ManageRow
        label={strings('pro_hub.membership.cancel_membership')}
        description={
          isBlocked
            ? strings('pro_hub.membership.cancel_not_allowed')
            : undefined
        }
        descriptionTestID={
          isBlocked ? MembershipTestIds.CANCEL_NOT_ALLOWED : undefined
        }
        onPress={isBlocked ? undefined : onCancel}
        testID={MembershipTestIds.CANCEL_MEMBERSHIP_ROW}
        isDisabled={isBlocked}
      />
    );
  }

  return null;
};

// ─── Screen ───────────────────────────────────────────────────────────────────

const Membership = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const { isGlassHeader } = useProHubDeviceProfile();
  const { top } = useSafeAreaInsets();
  const subscription = useSelector(selectMoneyAccountPlusSubscription);
  const plusPricing = useSelector(selectMoneyAccountPlusPricing);
  const membershipDetails = useMemo(
    () => getMembershipDetails(subscription, plusPricing),
    [plusPricing, subscription],
  );
  const { amount: membershipValue } = useProHubTotalEarnings();
  // Pro Hub already observes this query. Reuse the cache and skip a second poll.
  const { ratePercentFormatted } = useMoneyPremiumVaultRate({
    refetchInterval: false,
  });
  const resumeSheetApy = ratePercentFormatted ?? MISSING_PREMIUM_APY;
  const {
    resumeMembership,
    isResuming,
    errorMessage: resumeErrorMessage,
    isResumedSheetVisible,
    dismissResumedSheet,
  } = useResumeMembership();
  const {
    openInvoices,
    isOpening: isOpeningInvoices,
    errorMessage: invoicesErrorMessage,
  } = useOpenMembershipInvoices();
  const manageAction = getMembershipManageAction(subscription);
  const showMoneyAccountIcon =
    subscription !== undefined &&
    subscription.paymentMethod.type !== PAYMENT_TYPES.byCard;

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleInvoices = useCallback(() => {
    // openInvoices reports its own failures, so the promise is intentionally not awaited.
    // eslint-disable-next-line no-void -- openInvoices handles its own errors.
    void openInvoices();
  }, [openInvoices]);

  const handleCancelMembership = useCallback(() => {
    navigation.navigate(Routes.PRO_HUB.CANCEL_MEMBERSHIP);
  }, [navigation]);

  // Live regions miss users whose focus stays on the row. Announce the
  // in-flight and failure states so VoiceOver and TalkBack hear them
  // (WCAG 4.1.3 status messages, 3.3.1 error identification).
  useEffect(() => {
    if (!isResuming) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('pro_hub.membership.resume_in_progress'),
    );
  }, [isResuming]);

  useEffect(() => {
    if (!resumeErrorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(resumeErrorMessage);
  }, [resumeErrorMessage]);

  useEffect(() => {
    if (!isOpeningInvoices) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('pro_hub.membership.invoices_in_progress'),
    );
  }, [isOpeningInvoices]);

  useEffect(() => {
    if (!invoicesErrorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(invoicesErrorMessage);
  }, [invoicesErrorMessage]);

  return (
    <View
      style={[tw.style('flex-1 bg-background-default'), { paddingTop: top }]}
      testID={MembershipTestIds.CONTAINER}
    >
      <HeaderBaseGlass
        isGlass={isGlassHeader}
        isFloating={false}
        className="px-4"
        startButtonIconProps={{
          iconName: IconName.ArrowLeft,
          onPress: handleBack,
          accessibilityLabel: strings('navigation.back'),
          testID: MembershipTestIds.BACK_BUTTON,
        }}
        textProps={{ testID: MembershipTestIds.HEADER_TITLE }}
      >
        {strings('pro_hub.membership.header_title')}
      </HeaderBaseGlass>

      <ScrollView
        contentContainerStyle={tw.style('px-4 pt-6 pb-10')}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Your plan ─────────────────────────────────────────────────── */}
        <Box testID={MembershipTestIds.STATS_SECTION}>
          <SectionHeading testID={MembershipTestIds.TITLE}>
            {strings('pro_hub.membership.title')}
          </SectionHeading>
          <InfoRow
            label={strings('pro_hub.membership.plan')}
            value={membershipDetails.plan}
            accessory={
              membershipDetails.trialLabel ? (
                <Tag
                  severity={TagSeverity.Info}
                  startIconName={IconName.Clock}
                  testID={MembershipTestIds.TRIAL_TAG}
                >
                  {membershipDetails.trialLabel}
                </Tag>
              ) : null
            }
            testID={MembershipTestIds.PLAN_ROW}
          />
          <InfoRow
            label={strings('pro_hub.membership.membership_value')}
            value={membershipValue}
            valueColor={
              hasPositiveEarnings(membershipValue)
                ? TextColor.SuccessDefault
                : TextColor.TextDefault
            }
            testID={MembershipTestIds.LIFETIME_EARNINGS_ROW}
          />
        </Box>

        <SectionDivider className="-mx-4" />

        {/* ── Payment details ───────────────────────────────────────────── */}
        <Box testID={MembershipTestIds.PAYMENT_SECTION}>
          <SectionHeading>
            {strings('pro_hub.membership.payment_details')}
          </SectionHeading>

          {/* Total row — strikethrough original + discounted price + savings */}
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
            testID={MembershipTestIds.TOTAL_ROW}
            className="py-4"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              {strings('pro_hub.membership.total')}
            </Text>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-x-3"
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextDefault}
                accessibilityLabel={
                  membershipDetails.totalOriginal
                    ? strings('pro_hub.membership.total_with_original_a11y', {
                        original: membershipDetails.totalOriginal,
                        total: membershipDetails.total,
                      })
                    : undefined
                }
              >
                {membershipDetails.totalOriginal ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextAlternative}
                    className="line-through"
                  >
                    {`${membershipDetails.totalOriginal} `}
                  </Text>
                ) : null}
                {membershipDetails.total}
              </Text>
              {membershipDetails.savingsNote ? (
                <Tag
                  severity={TagSeverity.Info}
                  startIconName={IconName.Tag}
                  testID={MembershipTestIds.SAVINGS_TAG}
                >
                  {membershipDetails.savingsNote}
                </Tag>
              ) : null}
            </Box>
          </Box>

          {/* Paying with */}
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
            testID={MembershipTestIds.PAYING_WITH_ROW}
            className="py-4"
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              fontWeight={FontWeight.Medium}
            >
              {strings('pro_hub.membership.paying_with')}
            </Text>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-x-2"
            >
              {showMoneyAccountIcon ? (
                <MoneyLogo
                  width={24}
                  height={24}
                  name="MoneyLogo"
                  testID={MembershipTestIds.PAYING_WITH_MONEY_ICON}
                />
              ) : null}
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={
                  showMoneyAccountIcon ? FontWeight.Regular : FontWeight.Medium
                }
                color={TextColor.TextDefault}
              >
                {membershipDetails.payingWith}
              </Text>
            </Box>
          </Box>

          <InfoRow
            label={strings(getRenewalRowLabelKey(subscription))}
            value={membershipDetails.renewsOn}
            testID={MembershipTestIds.RENEWS_ON_ROW}
          />
        </Box>

        <SectionDivider className="-mx-4" />

        {/* ── Manage ───────────────────────────────────────────────────────── */}
        <Box
          testID={MembershipTestIds.MANAGE_SECTION}
          className="flex flex-col"
        >
          <SectionHeading>
            {strings('pro_hub.membership.manage')}
          </SectionHeading>
          <ManageRow
            label={strings('pro_hub.membership.invoices')}
            onPress={handleInvoices}
            testID={MembershipTestIds.INVOICES_ROW}
            isDisabled={isOpeningInvoices}
            isBusy={isOpeningInvoices}
          />
          {invoicesErrorMessage ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              testID={MembershipTestIds.INVOICES_ERROR}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {invoicesErrorMessage}
            </Text>
          ) : null}
          <MembershipActionRow
            action={manageAction}
            isResuming={isResuming}
            onResume={resumeMembership}
            onCancel={handleCancelMembership}
          />
          {resumeErrorMessage ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              testID={MembershipTestIds.RESUME_ERROR}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {resumeErrorMessage}
            </Text>
          ) : null}
        </Box>
      </ScrollView>
      {isResumedSheetVisible && (
        <ResumeMembershipSheet
          apy={resumeSheetApy}
          rate={RESUME_CASHBACK_RATE}
          onClose={dismissResumedSheet}
        />
      )}
    </View>
  );
};

export default Membership;
