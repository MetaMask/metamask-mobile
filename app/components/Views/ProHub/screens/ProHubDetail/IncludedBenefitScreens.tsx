import { createWebviewNavDetails } from '../../../../../util/navigation/webviewNavigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  FontWeight,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import ClipboardManager from '../../../../../core/ClipboardManager';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Logger from '../../../../../util/Logger';
import { useOpenSocialSupport } from '../../../../UI/SocialFeed/hooks/useOpenSocialSupport';
import { METAMASK_EXTENSION_DOWNLOAD_URL } from '../../ProHub.constants';
import { useMembershipBannerModel } from '../../hooks/useMembershipBannerModel';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import ProHubDetailKeyValueRow from './ProHubDetailKeyValueRow';
import ProHubDetailLayout from './ProHubDetailLayout';
import ProHubDetailOffer from './ProHubDetailOffer';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

/** How long the copy icon shows a check after the ID is copied. */
const COPIED_FEEDBACK_DURATION_MS = 2000;

/** Padding of the included benefit screens: 32px under the header. */
const CONTENT_CLASS_NAME = 'px-4 pt-8 pb-6';

const COVERED_ITEMS = [
  { id: 'defi', labelKey: 'pro_hub.details.covered_defi' },
  { id: 'nft', labelKey: 'pro_hub.details.covered_nft' },
  { id: 'airdrop', labelKey: 'pro_hub.details.covered_airdrop' },
] as const;

export const PrioritySupport = () => {
  // Opens the MetaMask help center after the support consent sheet.
  const openSupport = useOpenSocialSupport();
  const { subscription } = useMembershipBannerModel();
  const membershipId = subscription?.id;
  const screenTestId = ProHubDetailTestIds.PRIORITY_SUPPORT;

  const [copied, setCopied] = useState(false);
  const resetTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => () => clearTimeout(resetTimeout.current), []);

  // The global copy alert is part of Main. This screen is outside Main, so the
  // alert does not show here. The icon turns into a check instead.
  const handleCopyId = useCallback(async () => {
    if (!membershipId) {
      return;
    }

    try {
      await ClipboardManager.setString(membershipId);
      AccessibilityInfo.announceForAccessibility(
        strings('pro_hub.details.membership_id_copied'),
      );
      setCopied(true);
      clearTimeout(resetTimeout.current);
      resetTimeout.current = setTimeout(
        () => setCopied(false),
        COPIED_FEEDBACK_DURATION_MS,
      );
    } catch (error) {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'PrioritySupport: failed to copy membership ID',
      );
    }
  }, [membershipId]);

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.also_included.priority_support.title')}
      testID={screenTestId}
      contentClassName={CONTENT_CLASS_NAME}
      cta={{
        label: strings('pro_hub.details.contact_support'),
        onPress: openSupport,
      }}
    >
      <ProHubDetailOffer
        eyebrow={strings('pro_hub.details.included_with_orange')}
        title={strings('pro_hub.details.priority_support_subtitle')}
        body={strings('pro_hub.details.priority_support_body')}
        screenTestId={screenTestId}
      />

      {membershipId ? (
        <Box className="mt-6">
          <ProHubDetailKeyValueRow
            label={strings('pro_hub.details.membership_id')}
            value={membershipId}
            trailingIconName={copied ? IconName.Check : IconName.Copy}
            onPress={() => {
              void handleCopyId();
            }}
            truncateValue
            testID={ProHubDetailTestIds.DETAIL_ROW(screenTestId, 'id')}
            valueTestID={ProHubDetailTestIds.DETAIL_ROW_VALUE(
              screenTestId,
              'id',
            )}
          />
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            className="mt-1"
            testID={ProHubDetailTestIds.MEMBERSHIP_ID_HINT(screenTestId)}
          >
            {strings('pro_hub.details.membership_id_hint')}
          </Text>
        </Box>
      ) : null}
    </ProHubDetailLayout>
  );
};

export const TransactionProtection = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { resetDate } = useProHubBenefitDetails();
  const screenTestId = ProHubDetailTestIds.TRANSACTION_PROTECTION;

  // Points to the MetaMask help center until dedicated transaction protection
  // article and terms URLs are available.
  const openHelpCenter = useCallback(
    (title: string) => {
      navigation.navigate(
        ...createWebviewNavDetails({ url: METAMASK_SUPPORT_URL, title }),
      );
    },
    [navigation],
  );
  const handleLearnMore = useCallback(
    () =>
      openHelpCenter(
        strings('pro_hub.also_included.transaction_protection.title'),
      ),
    [openHelpCenter],
  );
  const handleTerms = useCallback(
    () => openHelpCenter(strings('pro_hub.details.terms_apply')),
    [openHelpCenter],
  );
  const handleGetExtension = useCallback(() => {
    Linking.openURL(METAMASK_EXTENSION_DOWNLOAD_URL).catch((error: unknown) => {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'TransactionProtection: failed to open extension download URL',
      );
    });
  }, []);

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.also_included.transaction_protection.title')}
      testID={screenTestId}
      contentClassName={CONTENT_CLASS_NAME}
      cta={{
        label: strings('pro_hub.details.learn_more'),
        onPress: handleLearnMore,
      }}
    >
      <ProHubDetailOffer
        eyebrow={strings('pro_hub.details.included_with_orange')}
        title={strings('pro_hub.details.protection_title')}
        body={strings('pro_hub.details.protection_body')}
        screenTestId={screenTestId}
      />

      <Box className="mt-5">
        <ProHubDetailKeyValueRow
          label={strings('pro_hub.details.transactions')}
          value={strings('pro_hub.details.transactions_up_to')}
          testID={ProHubDetailTestIds.DETAIL_ROW(screenTestId, 'transactions')}
          valueTestID={ProHubDetailTestIds.DETAIL_ROW_VALUE(
            screenTestId,
            'transactions',
          )}
        />
        {resetDate ? (
          <ProHubDetailKeyValueRow
            label={strings('pro_hub.details.limit_resets')}
            value={resetDate}
            testID={ProHubDetailTestIds.DETAIL_ROW(screenTestId, 'resets')}
            valueTestID={ProHubDetailTestIds.DETAIL_ROW_VALUE(
              screenTestId,
              'resets',
            )}
          />
        ) : null}
      </Box>

      <Box className="mt-5 gap-y-3">
        <Text
          variant={TextVariant.HeadingSm}
          color={TextColor.TextDefault}
          accessibilityRole="header"
          testID={ProHubDetailTestIds.COVERED_TITLE(screenTestId)}
        >
          {strings('pro_hub.details.whats_covered')}
        </Text>
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="flex-wrap gap-x-4 gap-y-1"
        >
          {COVERED_ITEMS.map((item) => (
            <Box
              key={item.id}
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-x-2"
              testID={ProHubDetailTestIds.COVERED_ITEM(screenTestId, item.id)}
            >
              <Icon
                name={IconName.Check}
                size={IconSize.Sm}
                color={IconColor.IconDefault}
              />
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                fontWeight={FontWeight.Medium}
              >
                {strings(item.labelKey)}
              </Text>
            </Box>
          ))}
        </Box>
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.COVERED_NOTE(screenTestId)}
          fontWeight={FontWeight.Medium}
        >
          {`${strings('pro_hub.details.protection_note')} `}
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            fontWeight={FontWeight.Medium}
            className="underline"
            accessibilityRole="link"
            onPress={handleTerms}
            testID={ProHubDetailTestIds.TERMS_LINK(screenTestId)}
          >
            {strings('pro_hub.details.terms_apply')}
          </Text>
          .
        </Text>
      </Box>

      <Box className="mt-6">
        <BannerAlert
          severity={BannerAlertSeverity.Neutral}
          title={strings('pro_hub.details.extension_only_title')}
          description={strings('pro_hub.details.extension_only_body')}
          actionButtonLabel={strings('pro_hub.details.get_extension')}
          actionButtonOnPress={handleGetExtension}
          testID={ProHubDetailTestIds.EXTENSION_BANNER(screenTestId)}
        />
      </Box>
    </ProHubDetailLayout>
  );
};
