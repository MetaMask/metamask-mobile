import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  BottomSheet,
  Button,
  ButtonSize,
  ButtonVariant,
  Checkbox,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  useNavigation,
  useRoute,
  RouteProp,
  ParamListBase,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { strings } from '../../../../locales/i18n';
import {
  setDataSharingPreference,
  setShouldShowConsentSheet,
} from '../../../actions/security';
import { SUPPORT_CONSENT_SHEET_TEST_IDS } from './SupportConsentSheet.testIds';
import BottomSheetHeaderGlass from '../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';

export interface SupportConsentSheetParams {
  onConfirm: () => void;
  onReject: () => void;
}

/**
 * Consent sheet shown at every contact-support entry point until the user
 * saves a choice with "Save my preference". Once saved, `navigateToSupportConsent`
 * skips the sheet and applies the saved choice; the user can turn this off in
 * Settings > Security & privacy > "Remember my support preference".
 */
const SupportConsentSheet = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const dispatch = useDispatch();
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<RouteProp<ParamListBase, string>>();
  const { onConfirm, onReject } =
    (route.params as SupportConsentSheetParams) || {};
  const [savePreference, setSavePreference] = useState(true);

  const persistPreference = (shareData: boolean) => {
    if (!savePreference) {
      return;
    }
    dispatch(setShouldShowConsentSheet(false));
    dispatch(setDataSharingPreference(shareData));
  };

  // Intentionally distinct from handleReject: swipe/backdrop/header-close is a
  // pure dismiss (no support URL opened at all, nothing saved), while
  // "Don't share" explicitly opens the plain (non-enriched) support URL.
  const handleDismiss = () => {
    navigation.goBack();
  };

  const handleConfirm = () => {
    persistPreference(true);
    navigation.goBack();
    onConfirm?.();
  };

  const handleReject = () => {
    persistPreference(false);
    navigation.goBack();
    onReject?.();
  };

  return (
    <BottomSheet
      goBack={navigation.goBack}
      testID={SUPPORT_CONSENT_SHEET_TEST_IDS.CONTAINER}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleDismiss}
        closeButtonProps={{ testID: SUPPORT_CONSENT_SHEET_TEST_IDS.CLOSE }}
      >
        {strings('support_consent.title')}
      </BottomSheetHeaderGlass>
      <Text variant={TextVariant.BodyMd} className="px-4 pb-4">
        {strings('support_consent.description')}
      </Text>
      <Checkbox
        isSelected={savePreference}
        onChange={setSavePreference}
        label={strings('support_consent.save_preference')}
        className="px-4 pb-4"
        testID={SUPPORT_CONSENT_SHEET_TEST_IDS.SAVE_PREFERENCE}
      />
      {/* TMCU-1969 prototype: stacked actions with Continue on top. The MMDS
          vertical footer puts secondary first, so render the buttons directly. */}
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        isFullWidth
        className="mx-4"
        onPress={handleConfirm}
        testID={SUPPORT_CONSENT_SHEET_TEST_IDS.CONFIRM}
      >
        {strings('support_consent.confirm')}
      </Button>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Lg}
        isFullWidth
        className="mx-4 mt-4"
        onPress={handleReject}
        testID={SUPPORT_CONSENT_SHEET_TEST_IDS.REJECT}
      >
        {strings('support_consent.reject')}
      </Button>
    </BottomSheet>
  );
};

export default SupportConsentSheet;
