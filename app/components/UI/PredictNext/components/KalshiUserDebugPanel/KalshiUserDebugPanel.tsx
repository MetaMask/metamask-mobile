import React, { useCallback, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Engine from '../../../../../core/Engine';
import { resolveVenueAuthProfile } from '../../config/predictConfig';
import { selectPredictConfig } from '../../selectors/predictConfig';
import { KalshiUserDebugTestIds as TestIds } from './KalshiUserDebugPanel.testIds';

const getProfileId = (a2t: string | undefined): string | undefined => {
  const payload = a2t?.split('.')[1];
  if (!payload) {
    return undefined;
  }
  try {
    const claims = JSON.parse(
      // eslint-disable-next-line no-restricted-globals
      Buffer.from(
        payload.replaceAll('-', '+').replaceAll('_', '/'),
        'base64',
      ).toString('utf8'),
    ) as { sub?: unknown };
    return typeof claims.sub === 'string' ? claims.sub : undefined;
  } catch {
    return undefined;
  }
};

/**
 * TEMPORARY. Development-only button that shows the Kalshi profile ID so it
 * can be copied for support. Delete when the debug surface is no longer
 * needed.
 */
export const KalshiUserDebugPanel = (): React.ReactElement | null => {
  const config = useSelector(selectPredictConfig);
  const enabled = __DEV__ && resolveVenueAuthProfile(config) !== undefined;
  const [visible, setVisible] = useState(false);
  const [profileId, setProfileId] = useState<string>();

  const loadProfileId = useCallback(async (): Promise<void> => {
    try {
      const a2t = await Engine.controllerMessenger.call(
        'PredictDeviceAuthService:getA2t',
      );
      setProfileId(getProfileId(a2t));
    } catch {
      setProfileId(undefined);
    }
  }, []);

  const handleToggle = (): void => {
    if (visible) {
      setVisible(false);
      return;
    }
    setVisible(true);
    loadProfileId().catch(() => undefined);
  };

  const copyProfileId = (): void => {
    if (!profileId) {
      return;
    }
    Clipboard.setString(profileId);
    AccessibilityInfo.announceForAccessibility('Profile ID copied');
  };

  if (!enabled) {
    return null;
  }

  return (
    <Box className="gap-2">
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        onPress={handleToggle}
        testID={TestIds.OPEN}
      >
        User debug
      </Button>
      {visible ? (
        <Box className="gap-1">
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            Profile ID
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            <Text
              variant={TextVariant.BodySm}
              selectable
              className="flex-1"
              testID={TestIds.PROFILE_ID}
            >
              {profileId ?? '—'}
            </Text>
            {profileId ? (
              <ButtonIcon
                iconName={IconName.Copy}
                size={ButtonIconSize.Sm}
                onPress={copyProfileId}
                accessibilityLabel="Copy profile ID"
                testID={TestIds.COPY_PROFILE_ID}
              />
            ) : null}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
};
