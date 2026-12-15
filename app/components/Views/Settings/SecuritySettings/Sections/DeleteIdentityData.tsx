import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useSelector } from 'react-redux';
import {
  Box,
  ButtonSemantic,
  ButtonSemanticSeverity,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { useMfa } from '../../../../../util/identity/mfa';
import { selectKycSessionStatus } from '../../../../../selectors/kycController';
import { selectNeobankMarkets } from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectHasKalshiKycData } from '../../../../UI/KYC/Kalshi/selectHasKalshiKycData';
import { resetKalshiKycState } from '../../../../UI/KYC/Kalshi/resetKalshiKycState';
import { SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON } from '../SecuritySettings.constants';

type IdentityDataAudience = 'bank' | 'kalshi' | 'both';

const COPY_KEYS: Record<
  IdentityDataAudience,
  { description: string; confirm: string; success: string }
> = {
  bank: {
    description: 'identity_verification.delete_section_description',
    confirm: 'identity_verification.delete_confirm_message',
    success: 'identity_verification.delete_success_message',
  },
  kalshi: {
    description: 'identity_verification.delete_section_description_kalshi',
    confirm: 'identity_verification.delete_confirm_message_kalshi',
    success: 'identity_verification.delete_success_message_kalshi',
  },
  both: {
    description: 'identity_verification.delete_section_description_both',
    confirm: 'identity_verification.delete_confirm_message_both',
    success: 'identity_verification.delete_success_message_both',
  },
};

/**
 * Security settings section that deletes the encrypted identity data MetaMask
 * stores for every service the customer verified with: the neobank account
 * and Kalshi prediction markets. One button removes it all.
 *
 * Hidden until there is something to delete: a neobank customer needs an open
 * market and a started verification, a Kalshi customer needs to be past the
 * Kalshi terms. The copy follows whichever of the two apply.
 */
const DeleteIdentityData = () => {
  const neobankMarkets = useSelector(selectNeobankMarkets);
  const kycSessionStatus = useSelector(selectKycSessionStatus);
  const hasKalshiKycData = useSelector(selectHasKalshiKycData);
  const hasBankData = neobankMarkets.length > 0 && Boolean(kycSessionStatus);
  const audience: IdentityDataAudience = !hasKalshiKycData
    ? 'bank'
    : hasBankData
      ? 'both'
      : 'kalshi';
  const copyKeys = COPY_KEYS[audience];
  const [isDeleting, setIsDeleting] = useState(false);
  const { verifyOrEnroll } = useMfa();

  const deleteIdentityData = useCallback(async () => {
    setIsDeleting(true);
    try {
      const result = await verifyOrEnroll({
        methods: ['email_otp'],
        verifyWith: 'email_otp',
        reason: { operation: 'ukyc.deleteData' },
      });
      const aal2Token = result.token?.accessToken;
      if (!aal2Token) {
        throw new Error('DeleteIdentityData: MFA returned no AAL2 token');
      }

      await Engine.context.KycController.deleteEncryptedStorage({ aal2Token });
      try {
        resetKalshiKycState();
      } catch (resetError) {
        Logger.error(
          resetError as Error,
          'DeleteIdentityData: failed to reset Kalshi state after deletion',
        );
      }
      Alert.alert(
        strings('identity_verification.delete_success_title'),
        strings(copyKeys.success),
      );
    } catch (error) {
      if (getMfaErrorCode(error) === 'flow_cancelled') {
        return;
      }

      Logger.error(
        error as Error,
        'DeleteIdentityData: failed to delete identity data',
      );
      Alert.alert(
        strings('identity_verification.delete_error_title'),
        strings('identity_verification.delete_error_message'),
      );
    } finally {
      setIsDeleting(false);
    }
  }, [verifyOrEnroll, copyKeys.success]);

  const handleDeletePress = useCallback(() => {
    Alert.alert(
      strings('identity_verification.delete_confirm_title'),
      strings(copyKeys.confirm),
      [
        { text: strings('navigation.cancel'), style: 'cancel' },
        {
          text: strings('identity_verification.delete_identity_data'),
          style: 'destructive',
          onPress: deleteIdentityData,
        },
      ],
    );
  }, [deleteIdentityData, copyKeys.confirm]);

  if (!hasBankData && !hasKalshiKycData) {
    return null;
  }

  return (
    <Box className="mt-6">
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {strings('identity_verification.delete_section_title')}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        className="mt-2"
      >
        {strings(copyKeys.description)}
      </Text>
      <Box className="mt-4">
        <ButtonSemantic
          severity={ButtonSemanticSeverity.Danger}
          className="w-full"
          onPress={handleDeletePress}
          isLoading={isDeleting}
          isDisabled={isDeleting}
          testID={SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON}
        >
          {strings('identity_verification.delete_identity_data')}
        </ButtonSemantic>
      </Box>
    </Box>
  );
};

export default DeleteIdentityData;
