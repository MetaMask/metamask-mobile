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
import { getIdosRelayBaseUrl } from '../../../../../core/Engine/controllers/kyc/kyc-service-init';
import {
  isBetaBuild,
  isFlaskBuild,
  isProduction,
} from '../../../../../util/environment';
import {
  KALSHI_VENDOR,
  selectKalshiFlow,
} from '../../../KYC/Kalshi/kalshiFlow';
import type { KalshiOnboardingStatus } from '../../contracts/v1/onboarding';
import {
  KalshiOnboardingHttpError,
  KalshiOnboardingPolicyError,
} from '../../adapters/remote/KalshiOnboardingClient';
import { createKalshiActivationClient } from '../../walletActivation/createKalshiActivationClient';
import { resolveVenueAuthProfile } from '../../config/predictConfig';
import { selectPredictConfig } from '../../selectors/predictConfig';
import { probeKalshiSignature } from './probeKalshiSignature';
import { KalshiUserDebugTestIds as TestIds } from './KalshiUserDebugPanel.testIds';

const LOADING = 'loading…';

const describeVenueStatus = (status: KalshiOnboardingStatus): string => {
  const details = [
    status.intentStatus ? `intent ${status.intentStatus}` : undefined,
    status.balanceDollars ? `balance $${status.balanceDollars}` : undefined,
  ].filter((detail): detail is string => detail !== undefined);
  return details.length > 0
    ? `${status.state} · ${details.join(' · ')}`
    : status.state;
};

const describeVenueError = (error: unknown): string => {
  if (error instanceof KalshiOnboardingHttpError) {
    return error.code
      ? `HTTP ${error.status} ${error.code}`
      : `HTTP ${error.status}`;
  }
  if (error instanceof KalshiOnboardingPolicyError) {
    return `unsigned: ${error.rule}`;
  }
  return error instanceof Error ? `error: ${error.message}` : 'error';
};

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
 * Button shown outside production, beta, and Flask builds that shows the
 * Kalshi profile ID so it can be copied for support. Delete when the debug
 * surface is no longer needed.
 */
export const KalshiUserDebugPanel = (): React.ReactElement | null => {
  const config = useSelector(selectPredictConfig);
  const kalshiFlow = useSelector(selectKalshiFlow);
  const isKalshiApproved = kalshiFlow?.status === 'approved';
  const enabled =
    !isProduction() &&
    !isBetaBuild &&
    !isFlaskBuild &&
    resolveVenueAuthProfile(config) !== undefined;
  const [visible, setVisible] = useState(false);
  const [profileId, setProfileId] = useState<string>();
  const [venueState, setVenueState] = useState<string>();
  const [signatureCheck, setSignatureCheck] = useState<string>();
  const [kycStep, setKycStep] = useState<string>();
  const [stepUpStatus, setStepUpStatus] = useState<string>();
  const [stepUpLoading, setStepUpLoading] = useState(false);

  const handleKalshiStepUp = useCallback(async (): Promise<void> => {
    setStepUpLoading(true);
    setStepUpStatus(LOADING);
    try {
      const { KycService } = Engine.context;
      if (!KycService) {
        setStepUpStatus('KYC service unavailable');
        return;
      }
      const { sessionId } = await KycService.getStep(KALSHI_VENDOR);
      if (!sessionId) {
        setStepUpStatus('no session ID');
        return;
      }
      const relayBaseUrl = getIdosRelayBaseUrl().replace(/\/+$/, '');
      const url = `${relayBaseUrl}/sandbox/kyc/${encodeURIComponent(sessionId)}/kalshi_step_up`;
      const response = await fetch(url, { method: 'POST' });
      setStepUpStatus(
        response.ok ? `HTTP ${response.status} OK` : `HTTP ${response.status}`,
      );
    } catch (error: unknown) {
      setStepUpStatus(
        error instanceof Error ? `error: ${error.message}` : 'error',
      );
    } finally {
      setStepUpLoading(false);
    }
  }, []);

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

  /**
   * TEMPORARY. Reads the Kalshi venue state through predict-api (the signed
   * onboarding status route) and the step the local vendor controller saved.
   */
  const loadStatuses = useCallback((): void => {
    const vendor =
      Engine.context.VendorOnboardingController.state.vendors[KALSHI_VENDOR];
    setKycStep(`${vendor?.step?.id ?? '—'} / ${vendor?.status ?? '—'}`);
    setVenueState(LOADING);
    createKalshiActivationClient()
      .getStatus()
      .then((status) => setVenueState(describeVenueStatus(status)))
      .catch((error: unknown) => setVenueState(describeVenueError(error)));
  }, []);

  /** TEMPORARY. Tests the v1 signing profile without creating an order. */
  const loadSignatureCheck = useCallback((): void => {
    setSignatureCheck(LOADING);
    probeKalshiSignature()
      .then(setSignatureCheck)
      .catch((error: unknown) =>
        setSignatureCheck(
          error instanceof Error ? `error: ${error.message}` : 'error',
        ),
      );
  }, []);

  const handleToggle = (): void => {
    if (visible) {
      setVisible(false);
      return;
    }
    setVisible(true);
    loadProfileId().catch(() => undefined);
    loadStatuses();
    loadSignatureCheck();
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
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        onPress={() => {
          handleKalshiStepUp().catch(() => undefined);
        }}
        isDisabled={!isKalshiApproved || stepUpLoading}
        testID={TestIds.STEP_UP}
      >
        {isKalshiApproved
          ? 'Kalshi step-up'
          : 'Kalshi step-up (requires approved user)'}
      </Button>
      {stepUpStatus ? (
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          selectable
          testID={TestIds.STEP_UP_STATUS}
        >
          {stepUpStatus}
        </Text>
      ) : null}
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
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            Kalshi state
          </Text>
          <Text
            variant={TextVariant.BodySm}
            selectable
            testID={TestIds.VENUE_STATE}
          >
            {venueState ?? '—'}
          </Text>
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            Kalshi signature
          </Text>
          <Text
            variant={TextVariant.BodySm}
            selectable
            testID={TestIds.SIGNATURE_CHECK}
          >
            {signatureCheck ?? '—'}
          </Text>
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            KYC step
          </Text>
          <Text
            variant={TextVariant.BodySm}
            selectable
            testID={TestIds.KYC_STEP}
          >
            {kycStep ?? '—'}
          </Text>
        </Box>
      ) : null}
    </Box>
  );
};
