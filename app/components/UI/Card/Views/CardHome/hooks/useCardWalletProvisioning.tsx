import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import Routes from '../../../../../../constants/navigation/Routes';
import type { AppStackNavigationProp } from '../../../../../../core/NavigationService/types';
import {
  getWalletName,
  usePushProvisioning,
  type ProvisioningError,
} from '../../../pushProvisioning';
import { ProvisioningErrorCode } from '../../../pushProvisioning/types';
import { buildProvisioningUserAddress } from '../../../util/buildUserAddress';
import {
  CardStatus,
  type CardHomeData,
} from '../../../../../../core/Engine/controllers/card-controller/provider-types';

export type WalletEntry = 'push' | 'instructions' | 'none';

export function resolveWalletEntry({
  cardStatus,
  isEligibilityLoading,
  canAddToWallet,
  isCardInWallet,
  platformWalletSupported,
  walletAvailable = true,
}: {
  cardStatus: CardStatus | undefined;
  isEligibilityLoading: boolean;
  canAddToWallet: boolean;
  isCardInWallet: boolean;
  platformWalletSupported: boolean;
  /**
   * False when the platform has no wallet to set up for this user, e.g. iOS
   * in a region without Apple Pay. No wallet entry is offered at all.
   */
  walletAvailable?: boolean;
}): WalletEntry {
  if (cardStatus !== CardStatus.ACTIVE) return 'none';
  if (!walletAvailable) return 'none';
  if (canAddToWallet) return 'push';
  if (!platformWalletSupported) return 'instructions';
  if (isEligibilityLoading || isCardInWallet) return 'none';
  return 'instructions';
}

export function useCardWalletProvisioning(
  data: CardHomeData | null | undefined,
  options?: {
    onSuccess?: () => void;
    platformWalletSupported?: boolean;
    /**
     * False when the platform has no wallet to set up for this user (iOS in
     * a region without Apple Pay). Hides the wallet entry entirely.
     */
    walletAvailable?: boolean;
  },
) {
  const navigation = useNavigation<AppStackNavigationProp>();
  const walletProvisioning = data?.walletProvisioning ?? null;

  const userAddressForProvisioning = useMemo(() => {
    const addr = data?.account?.shippingAddress;
    if (!addr || !walletProvisioning) {
      return undefined;
    }
    return buildProvisioningUserAddress(
      {
        addressLine1: addr.line1,
        addressLine2: addr.line2 ?? null,
        city: addr.city,
        usState: addr.state ?? null,
        zip: addr.postalCode,
        phoneNumber: null,
        phoneCountryCode: null,
      },
      walletProvisioning.cardholderName,
    );
  }, [data?.account?.shippingAddress, walletProvisioning]);

  const {
    initiateProvisioning,
    isProvisioning,
    isLoading,
    canAddToWallet,
    isCardInWallet,
    pendingVerificationDevices,
    canOpenInWallet,
    openInWallet,
    hideProvisioningUi,
  } = usePushProvisioning({
    cardId: data?.card?.id,
    walletProvisioning,
    userAddress: userAddressForProvisioning,
    onSuccess: (result) => {
      if (result?.activationState === 'requires_activation') {
        return;
      }
      if (Platform.OS === 'ios') {
        navigation.replace(Routes.CARD.APPLE_PAY_CONFIRMATION);
      } else {
        toast({
          title: strings('card.push_provisioning.success_message', {
            walletName: getWalletName(),
          }),
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        });
      }
      options?.onSuccess?.();
    },
    onError: (provisioningError: ProvisioningError) => {
      if (provisioningError.code === ProvisioningErrorCode.WALLET_DECLINED) {
        return;
      }
      toast({
        title:
          provisioningError.message ||
          strings('card.push_provisioning.error_unknown'),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    },
  });

  const walletEntry = hideProvisioningUi
    ? 'none'
    : resolveWalletEntry({
        cardStatus: data?.card?.status,
        isEligibilityLoading: isLoading,
        canAddToWallet,
        isCardInWallet,
        platformWalletSupported: options?.platformWalletSupported ?? false,
        walletAvailable: options?.walletAvailable ?? true,
      });

  return {
    initiateProvisioning,
    isProvisioning,
    isLoading,
    canAddToWallet,
    isCardInWallet,
    pendingVerificationDevices,
    canOpenInWallet,
    openInWallet,
    walletEntry,
  };
}
