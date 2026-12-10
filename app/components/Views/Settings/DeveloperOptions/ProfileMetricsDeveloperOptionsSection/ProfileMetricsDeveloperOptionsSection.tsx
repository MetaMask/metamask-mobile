import React, { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { ProfileMetricsSyncResult } from '@metamask/profile-metrics-controller';
import type { RootState } from '../../../../../reducers';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import { ProfileMetricsDeveloperOptionsSectionSelectorsIDs as IDs } from './ProfileMetricsDeveloperOptionsSection.testIds';

/** Developer-only entry point for exercising the real immediate-sync action. */
const ProfileMetricsDeveloperOptionsSection = (): React.JSX.Element => {
  const status = useSelector(
    (state: RootState) =>
      state.engine.backgroundState.ProfileMetricsController
        .profileMetricsSyncStatus,
  );
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ProfileMetricsSyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncNow = async (): Promise<void> => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setPending(true);
    setResult(null);
    setError(null);
    AccessibilityInfo.announceForAccessibility(
      strings('app_settings.developer_options.profile_metrics.pending'),
    );
    try {
      const nextResult = await Engine.controllerMessenger.call(
        'ProfileMetricsController:syncNow',
      );
      setResult(nextResult);
      AccessibilityInfo.announceForAccessibility(
        strings('app_settings.developer_options.profile_metrics.finished'),
      );
    } catch {
      // Do not display or log unexpected error payloads containing account data.
      const message = strings(
        'app_settings.developer_options.profile_metrics.error',
      );
      setError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <Box className="gap-3 py-4">
      <Text variant={TextVariant.HeadingLg} accessibilityRole="header">
        {strings('app_settings.developer_options.profile_metrics.title')}
      </Text>
      <Text color={TextColor.TextAlternative}>
        {strings('app_settings.developer_options.profile_metrics.description')}
      </Text>
      <Text testID={IDs.STATUS}>
        {strings('app_settings.developer_options.profile_metrics.status', {
          status,
        })}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        isFullWidth
        isDisabled={pending || status === 'syncing'}
        accessibilityState={{ busy: pending }}
        onPress={() => {
          syncNow().catch(() => undefined);
        }}
        testID={IDs.SYNC_NOW}
      >
        {strings(
          pending
            ? 'app_settings.developer_options.profile_metrics.pending'
            : 'app_settings.developer_options.profile_metrics.sync_now',
        )}
      </Button>
      {result && (
        <Text selectable testID={IDs.RESULT}>
          {JSON.stringify(result, null, 2)}
        </Text>
      )}
      {error && (
        <Text accessibilityRole="alert" testID={IDs.ERROR}>
          {error}
        </Text>
      )}
    </Box>
  );
};

export default ProfileMetricsDeveloperOptionsSection;
