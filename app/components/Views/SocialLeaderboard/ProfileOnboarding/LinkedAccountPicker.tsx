import {
  AvatarAccount,
  AvatarAccountSize,
  BottomSheetDialog,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { getAvatarAccountVariant } from '../../../../component-library/components-temp/MultichainAccounts/avatarAccountVariant';
import { selectAvatarAccountType } from '../../../../selectors/settings';
import { useTheme } from '../../../../util/theme';
import type { LinkableSocialAccount } from '../hooks/useLinkableSocialAccounts';
import SocialAccountSectionList from '../shared/SocialAccountSectionList';
import TradingActivityBenefits from '../shared/TradingActivityBenefits';
import { SocialProfileOnboardingSelectorsIDs } from './SocialProfileOnboardingView.testIds';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  accountList: {
    maxHeight: 420,
  },
});

interface LinkedAccountPickerProps {
  accounts: LinkableSocialAccount[];
  /** Listed at the bottom of the sheet, dimmed, and not selectable. */
  unsupportedAccounts?: LinkableSocialAccount[];
  selectedAccountId: string | null;
  shareTradingActivity: boolean;
  onSelect: (account: LinkableSocialAccount) => void;
  onShareTradingActivityChange: (shareTradingActivity: boolean) => void;
}

/**
 * Account step controls: a grouped card with the linked account and the
 * trading-activity switch, then the benefit list. The sheet lists accounts
 * with the homepage account cell.
 */
const LinkedAccountPicker: React.FC<LinkedAccountPickerProps> = ({
  accounts,
  unsupportedAccounts = [],
  selectedAccountId,
  shareTradingActivity,
  onSelect,
  onShareTradingActivityChange,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { colors } = useTheme();
  const avatarAccountType = useSelector(selectAvatarAccountType);
  const avatarVariant = getAvatarAccountVariant(avatarAccountType);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const selectedAccount = accounts.find(
    (account) => account.id === selectedAccountId,
  );
  // This row keeps its own text so the label can fill the row, and the native
  // switch carries the accessible name.
  const tradingActivityLabel = strings(
    'social_leaderboard.manage_profile.show_trading_activity',
  );
  const linkedAccountLabel = strings(
    'social_leaderboard.profile_onboarding.linked_account',
  );
  const selectedAccountName =
    selectedAccount?.name ??
    strings('social_leaderboard.profile_onboarding.select_account');

  const closeSheet = useCallback(() => {
    setIsSheetOpen(false);
  }, []);

  const handleSelect = useCallback(
    (account: LinkableSocialAccount) => {
      onSelect(account);
      setIsSheetOpen(false);
    },
    [onSelect],
  );

  return (
    <Box className="flex-1">
      <Box gap={3}>
        <Box className="mb-3 overflow-hidden rounded-2xl bg-muted">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${linkedAccountLabel}, ${selectedAccountName}`}
            onPress={() => setIsSheetOpen(true)}
            testID={SocialProfileOnboardingSelectorsIDs.ACCOUNT_SELECTOR}
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Between}
              className="h-14 pl-4 pr-3"
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                className="mr-2 flex-1"
              >
                {linkedAccountLabel}
              </Text>
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                className="min-w-0 flex-shrink"
                gap={2}
              >
                {selectedAccount ? (
                  <AvatarAccount
                    address={selectedAccount.address}
                    size={AvatarAccountSize.Sm}
                    variant={avatarVariant}
                  />
                ) : null}
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                  numberOfLines={1}
                  className="flex-shrink"
                >
                  {selectedAccountName}
                </Text>
                <Icon
                  name={IconName.ArrowDown}
                  size={IconSize.Sm}
                  color={IconColor.IconAlternative}
                />
              </Box>
            </Box>
          </Pressable>

          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="h-14 border-t border-muted pl-4 pr-3"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              className="mr-2 flex-1"
            >
              {tradingActivityLabel}
            </Text>
            {/* The native switch draws at the top of a stretched frame. A 32px
                slot matches the control, and the row centers that slot on the label. */}
            <Box className="h-8 items-center justify-center">
              <Switch
                value={shareTradingActivity}
                onValueChange={onShareTradingActivityChange}
                accessibilityRole="switch"
                accessibilityLabel={tradingActivityLabel}
                accessibilityState={{ checked: shareTradingActivity }}
                testID={
                  SocialProfileOnboardingSelectorsIDs.SHARE_ACTIVITY_SWITCH
                }
              />
            </Box>
          </Box>
        </Box>

        <TradingActivityBenefits
          isTradingActivityShown={shareTradingActivity}
          testID={SocialProfileOnboardingSelectorsIDs.ACCOUNT_BENEFITS}
        />
      </Box>

      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-auto text-center"
        testID={SocialProfileOnboardingSelectorsIDs.ACCOUNT_CHANGE_FOOTNOTE}
      >
        {strings(
          'social_leaderboard.profile_onboarding.link_account_change_footnote',
        )}
      </Text>

      {isSheetOpen ? (
        <Modal
          visible
          transparent
          animationType="none"
          statusBarTranslucent
          onRequestClose={closeSheet}
        >
          <SafeAreaProvider>
            <GestureHandlerRootView style={styles.root}>
              <Box className="absolute inset-0">
                <Pressable
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: colors.overlay.default },
                  ]}
                  onPress={closeSheet}
                  accessibilityRole="button"
                  testID={
                    SocialProfileOnboardingSelectorsIDs.ACCOUNT_SHEET_BACKDROP
                  }
                />
                <BottomSheetDialog
                  onClose={closeSheet}
                  testID={SocialProfileOnboardingSelectorsIDs.ACCOUNT_SHEET}
                >
                  <BottomSheetHeaderGlass
                    isGlass={isGlassHeader}
                    onClose={closeSheet}
                    closeButtonProps={{
                      testID:
                        SocialProfileOnboardingSelectorsIDs.ACCOUNT_SHEET_CLOSE,
                    }}
                  >
                    {strings(
                      'social_leaderboard.profile_onboarding.select_account',
                    )}
                  </BottomSheetHeaderGlass>
                  <ScrollView style={styles.accountList}>
                    <SocialAccountSectionList
                      accounts={accounts}
                      onSelect={handleSelect}
                      rowTestIdPrefix={
                        SocialProfileOnboardingSelectorsIDs.ACCOUNT_ROW
                      }
                      selectedAccountId={selectedAccount?.id}
                      unsupportedSection={{
                        title: strings(
                          'social_leaderboard.unsupported_accounts',
                        ),
                        accounts: unsupportedAccounts,
                      }}
                    />
                  </ScrollView>
                </BottomSheetDialog>
              </Box>
            </GestureHandlerRootView>
          </SafeAreaProvider>
        </Modal>
      ) : null}
    </Box>
  );
};

export default LinkedAccountPicker;
