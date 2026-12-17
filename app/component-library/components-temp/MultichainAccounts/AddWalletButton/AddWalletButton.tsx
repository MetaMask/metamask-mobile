import React from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { useAccountsOperationsLoadingStates } from '../../../../util/accounts/useAccountsOperationsLoadingStates';
import CapsuleGlass from '../../CapsuleGlass';

export interface AddWalletButtonProps {
  onPress: () => void;
  testID?: string;
  /** Optional container class override (defaults to `px-4 pb-5 pt-6`). */
  containerClassName?: string;
}

const AddWalletButton = ({
  onPress,
  testID,
  containerClassName = 'px-4 pb-5 pt-6',
}: AddWalletButtonProps) => {
  const tw = useTailwind();
  const { isAccountSyncingInProgress, loadingMessage } =
    useAccountsOperationsLoadingStates();
  const label = isAccountSyncingInProgress
    ? loadingMessage
    : strings('multichain_accounts.add_wallet');

  // A full-width capsule on the same `CapsuleGlass` primitive as the header
  // icons, so it matches their glass/blur/section treatment on every platform.
  // The label sits on the capsule material so it never paints a solid fill.
  return (
    <Box className={containerClassName}>
      <Pressable
        onPress={onPress}
        disabled={isAccountSyncingInProgress}
        testID={testID}
        style={({ pressed }) => [pressed && tw.style('opacity-70')]}
      >
        <CapsuleGlass className="h-12 w-full justify-center px-5">
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
            gap={2}
          >
            {isAccountSyncingInProgress ? (
              <ActivityIndicator size="small" />
            ) : null}
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {label}
            </Text>
          </Box>
        </CapsuleGlass>
      </Pressable>
    </Box>
  );
};

export default AddWalletButton;
