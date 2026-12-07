import React, { useCallback, useRef } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconColor,
  IconSize,
  Spinner,
  Text,
  TextVariant,
  toast,
  ToastSeverity,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { strings } from '../../../../../../locales/i18n';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { useImmersveFunding } from '../../hooks/useImmersveFunding';
import { useFundingAccountName } from '../../hooks/useFundingAccountName';
import { UserCancelledError } from '../../hooks/useCardDelegation';
import {
  CardActions,
  CardEntryPoint,
  withCardProvider,
} from '../../util/metrics';
import { CardProviderIds } from '../../../../../core/Engine/controllers/card-controller/provider-types';
import { ImmersveRevokeAllowanceSheetTestIds } from './ImmersveRevokeAllowanceSheet.testIds';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

export interface ImmersveRevokeAllowanceSheetRouteParams {
  entrypoint?: CardEntryPoint | string;
}

const ImmersveRevokeAllowanceSheet = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { revokeFunding } = useImmersveFunding();
  const fundingAccountName = useFundingAccountName();
  const routeParams = route.params as
    | ImmersveRevokeAllowanceSheetRouteParams
    | undefined;
  const entrypoint =
    routeParams?.entrypoint ?? CardEntryPoint.CARD_HOME_REVOKE_ALLOWANCE;

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const showPendingToast = useCallback(() => {
    toast({
      title: strings('card.revoke_allowance_sheet.pending_title', {
        accountName: fundingAccountName,
      }),
      hasNoTimeout: true,
      showCloseButton: false,
      startAccessory: (
        <Spinner
          color={IconColor.IconDefault}
          spinnerIconProps={{ size: IconSize.Lg }}
        />
      ),
    });
  }, [fundingAccountName]);

  const showSuccessToast = useCallback(() => {
    toast({
      severity: ToastSeverity.Success,
      title: strings('card.revoke_allowance_sheet.success_title', {
        accountName: fundingAccountName,
      }),
      showCloseButton: false,
    });
  }, [fundingAccountName]);

  const showErrorToast = useCallback(() => {
    toast({
      severity: ToastSeverity.Danger,
      title: strings('card.revoke_allowance_sheet.error'),
      showCloseButton: false,
    });
  }, []);

  const handleRevoke = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
        .addProperties(
          withCardProvider(CardProviderIds.Immersve, {
            action: CardActions.REVOKE_ALLOWANCE_CONFIRM,
            entrypoint,
          }),
        )
        .build(),
    );

    // Close first so the approve confirmation is not stacked behind the sheet.
    sheetRef.current?.onCloseBottomSheet(() => {
      showPendingToast();
      revokeFunding()
        .then(() => {
          showSuccessToast();
          Engine.context.CardController.fetchCardHomeData({
            force: true,
          }).catch(() => undefined);
        })
        .catch((error: unknown) => {
          if (error instanceof UserCancelledError) {
            // Nothing to report, but the pending toast has no timeout — it
            // would otherwise stay on screen forever.
            toast.dismiss();
            return;
          }
          showErrorToast();
        });
    });
  }, [
    trackEvent,
    createEventBuilder,
    entrypoint,
    revokeFunding,
    showPendingToast,
    showSuccessToast,
    showErrorToast,
  ]);

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={ImmersveRevokeAllowanceSheetTestIds.CONTAINER}
      keyboardAvoidingViewEnabled={false}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{
          testID: ImmersveRevokeAllowanceSheetTestIds.CLOSE_BUTTON,
        }}
      >
        <Text
          variant={TextVariant.HeadingSm}
          numberOfLines={1}
          testID={ImmersveRevokeAllowanceSheetTestIds.TITLE}
        >
          {strings('card.revoke_allowance_sheet.title')}
        </Text>
      </BottomSheetHeaderGlass>
      <Box className="px-4">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          className="pb-4 text-alternative"
          testID={ImmersveRevokeAllowanceSheetTestIds.DESCRIPTION}
        >
          {strings('card.revoke_allowance_sheet.description')}
        </Text>
        <Box className="gap-4 pt-4">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={handleClose}
            isFullWidth
            testID={ImmersveRevokeAllowanceSheetTestIds.KEEP_BUTTON}
          >
            {strings('money.metamask_card.unlink_card_sheet_keep_linked')}
          </Button>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            onPress={handleRevoke}
            isFullWidth
            testID={ImmersveRevokeAllowanceSheetTestIds.REVOKE_BUTTON}
          >
            {strings('card.revoke_allowance_sheet.unlink_button')}
          </Button>
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default ImmersveRevokeAllowanceSheet;
