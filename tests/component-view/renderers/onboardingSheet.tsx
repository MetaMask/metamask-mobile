import '../mocks';
import React from 'react';
import { FeatureFlagNames } from '../../../app/constants/featureFlags';
import Routes from '../../../app/constants/navigation/Routes';
import OnboardingSheet, {
  type OnboardingSheetProps,
} from '../../../app/components/Views/Onboarding/OnboardingSheet';
import { renderComponentViewScreen } from '../render';
import { initialStateSeedlessOnboarding } from '../presets/seedlessOnboarding';

interface RenderOnboardingSheetOptions {
  qrSyncEnabled?: boolean;
  createWallet?: boolean;
  loadingProvider?: OnboardingSheetProps['loadingProvider'];
  onPressImportFromExtension?: () => void;
  onPressContinueWithTelegram?: OnboardingSheetProps['onPressContinueWithTelegram'];
}

export function renderOnboardingSheet(
  options: RenderOnboardingSheetOptions = {},
): ReturnType<typeof renderComponentViewScreen> {
  const {
    qrSyncEnabled = false,
    createWallet = false,
    loadingProvider = null,
    onPressImportFromExtension,
    onPressContinueWithTelegram,
  } = options;

  const state = initialStateSeedlessOnboarding()
    .withRemoteFeatureFlags({
      [FeatureFlagNames.qrSyncEnabled]: qrSyncEnabled,
    })
    .build();

  function OnboardingSheetScreen() {
    return (
      <OnboardingSheet
        onDismiss={() => undefined}
        createWallet={createWallet}
        loadingProvider={loadingProvider}
        onPressImportFromExtension={onPressImportFromExtension}
        onPressContinueWithTelegram={onPressContinueWithTelegram}
      />
    );
  }

  return renderComponentViewScreen(
    OnboardingSheetScreen as unknown as React.ComponentType,
    { name: Routes.SHEET.ONBOARDING_SHEET },
    { state },
  );
}
