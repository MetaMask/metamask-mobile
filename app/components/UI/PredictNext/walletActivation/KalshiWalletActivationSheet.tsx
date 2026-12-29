import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal } from 'react-native';
import {
  AvatarAccount,
  AvatarAccountSize,
  AvatarAccountVariant,
  AvatarNetwork,
  AvatarNetworkSize,
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import ModalSafeAreaProvider from '../../../../component-library/components-temp/ModalSafeAreaProvider';
import { NETWORKS_CHAIN_ID } from '../../../../constants/network';
import { formatAddress } from '../../../../util/address';
import { getNetworkImageSource } from '../../../../util/networks';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';
import type { KalshiWalletActivation } from './useKalshiWalletActivation';

/** Disables the buttons for `Retry-After` seconds after a rate limit. */
const useCooldown = (seconds?: number): boolean => {
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!seconds) {
      setCooling(false);
      return undefined;
    }
    setCooling(true);
    const timer = setTimeout(() => setCooling(false), seconds * 1_000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return cooling;
};

interface KalshiWalletActivationSheetProps {
  activation: KalshiWalletActivation;
  walletAddress: string;
  accountName?: string;
  onDismiss: () => void;
}

export const KalshiWalletActivationSheet = ({
  activation,
  walletAddress,
  accountName,
  onDismiss,
}: KalshiWalletActivationSheetProps) => {
  const { state } = activation;
  const cooling = useCooldown(state.cooldownSec);
  const disabled = state.busy || cooling;
  const networkName = strings(
    'predict_next.wallet_activation.sheet.network_base',
  );

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onDismiss}
    >
      <ModalSafeAreaProvider>
        <BottomSheet onClose={onDismiss} testID={TestIds.SHEET}>
          <Box className="gap-4 px-4 pb-4 pt-2">
            {state.step === 'wallet' && (
              <>
                <Text variant={TextVariant.HeadingSm}>
                  {strings('predict_next.wallet_activation.sheet.title')}
                </Text>
                <Text variant={TextVariant.BodyMd}>
                  {strings('predict_next.wallet_activation.sheet.description')}
                </Text>
                <Text variant={TextVariant.BodySm}>
                  {strings('predict_next.wallet_activation.sheet.wallet_label')}
                </Text>
                <Box className="flex-row items-center gap-3">
                  <AvatarAccount
                    size={AvatarAccountSize.Md}
                    address={walletAddress}
                    variant={AvatarAccountVariant.Maskicon}
                  />
                  <Box className="min-w-0 flex-1 gap-1">
                    {accountName && (
                      <Text
                        variant={TextVariant.BodyMd}
                        testID={TestIds.WALLET_NAME}
                      >
                        {accountName}
                      </Text>
                    )}
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      testID={TestIds.WALLET_ADDRESS}
                    >
                      {formatAddress(walletAddress, 'short')}
                    </Text>
                  </Box>
                  <Tag
                    severity={TagSeverity.Neutral}
                    testID={TestIds.WALLET_NETWORK}
                    startAccessory={
                      <AvatarNetwork
                        size={AvatarNetworkSize.Xs}
                        name={networkName}
                        src={getNetworkImageSource({
                          chainId: NETWORKS_CHAIN_ID.BASE,
                        })}
                      />
                    }
                  >
                    <Text>{networkName}</Text>
                  </Tag>
                </Box>
                <Button
                  variant={ButtonVariant.Primary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  isDisabled={disabled}
                  onPress={activation.activate}
                  testID={TestIds.ACTIVATE}
                >
                  {strings('predict_next.wallet_activation.sheet.activate')}
                </Button>
                <Button
                  variant={ButtonVariant.Tertiary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  onPress={onDismiss}
                  testID={TestIds.NOT_NOW}
                >
                  {strings('predict_next.wallet_activation.sheet.not_now')}
                </Button>
              </>
            )}
            {state.step === 'working' && (
              <Box className="items-center gap-3 py-6" testID={TestIds.WORKING}>
                <ActivityIndicator />
                <Text variant={TextVariant.BodyMd}>
                  {strings('predict_next.wallet_activation.sheet.working')}
                </Text>
              </Box>
            )}
            {state.step === 'done' && (
              <>
                <Text variant={TextVariant.HeadingSm} testID={TestIds.DONE}>
                  {strings('predict_next.wallet_activation.sheet.done_title')}
                </Text>
                <Text variant={TextVariant.BodyMd}>
                  {strings(
                    'predict_next.wallet_activation.sheet.done_description',
                  )}
                </Text>
                <Button
                  variant={ButtonVariant.Primary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  onPress={onDismiss}
                  testID={TestIds.CLOSE}
                >
                  {strings('predict_next.wallet_activation.sheet.done')}
                </Button>
              </>
            )}
            {state.step === 'error' && (
              <>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                  testID={TestIds.MESSAGE}
                >
                  {strings(
                    `predict_next.wallet_activation.errors.${
                      state.message ?? 'generic'
                    }`,
                  )}
                </Text>
                {state.retryable && (
                  <Button
                    variant={ButtonVariant.Primary}
                    size={ButtonSize.Lg}
                    isFullWidth
                    isDisabled={disabled}
                    onPress={activation.retry}
                    testID={TestIds.TRY_AGAIN}
                  >
                    {strings('predict_next.wallet_activation.sheet.try_again')}
                  </Button>
                )}
                <Button
                  variant={ButtonVariant.Secondary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  onPress={onDismiss}
                  testID={TestIds.CLOSE}
                >
                  {strings('predict_next.wallet_activation.sheet.close')}
                </Button>
              </>
            )}
          </Box>
        </BottomSheet>
      </ModalSafeAreaProvider>
    </Modal>
  );
};
