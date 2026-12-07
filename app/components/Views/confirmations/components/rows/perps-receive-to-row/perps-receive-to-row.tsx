import React, { useCallback, useRef, useState } from 'react';
import { Modal, Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  AvatarTokenSize,
  BottomSheet,
  BottomSheetHeader,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  ListItemSelect,
  RadioButton,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';

import { strings } from '../../../../../../../locales/i18n';
import { selectPerpsLighterProviderEnabledFlag } from '../../../../../UI/Perps/selectors/featureFlags';
import { isLighterProviderEnabled } from '../../../../../UI/Perps/utils/lighterFeatureFlags';
import { PerpsReceiveToSelectorsIDs } from '../../../ConfirmationView.testIds';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { PerpsBalanceAvatar } from '../../perps-confirmations/perps-balance-avatar';
import { usePerpsProviderBalance } from '../usePerpsProviderBalance';

export type PerpsReceiveDestination = 'hyperliquid' | 'lighter';

const DESTINATIONS: PerpsReceiveDestination[] = ['hyperliquid', 'lighter'];

export const DEFAULT_PERPS_RECEIVE_DESTINATION: PerpsReceiveDestination =
  'hyperliquid';

interface PerpsReceiveToRowProps {
  destination: PerpsReceiveDestination;
  onDestinationChange: (destination: PerpsReceiveDestination) => void;
}

// The balance hook needs `PerpsStreamProvider`, which only the Perps stack
// mounts, so it must not run on custom-amount screens where the row is hidden.
const PerpsReceiveToSelect: React.FC<PerpsReceiveToRowProps> = ({
  destination,
  onDestinationChange,
}) => {
  const providerBalance = usePerpsProviderBalance();
  const sheetRef = useRef<BottomSheetRef>(null);
  const [isSheetVisible, setIsSheetVisible] = useState(false);

  const closeSheet = useCallback(() => {
    setIsSheetVisible(false);
  }, []);

  const handleSelect = useCallback(
    (next: PerpsReceiveDestination) => {
      onDestinationChange(next);
      sheetRef.current?.onCloseBottomSheet();
      setIsSheetVisible(false);
    },
    [onDestinationChange],
  );

  const rowLabel = strings('confirm.label.to');
  const selectedLabel = strings(`confirm.perps_receive_to.${destination}`);
  const selectedBalance = providerBalance[destination];

  return (
    <>
      <Pressable
        accessibilityLabel={`${rowLabel}, ${selectedLabel}, ${selectedBalance}`}
        accessibilityRole="button"
        onPress={() => setIsSheetVisible(true)}
        testID={PerpsReceiveToSelectorsIDs.ROW}
      >
        <Box
          alignItems={BoxAlignItems.Center}
          flexDirection={BoxFlexDirection.Row}
          gap={2}
          justifyContent={BoxJustifyContent.Between}
          paddingBottom={3}
          paddingHorizontal={2}
        >
          <Text
            className="shrink-0"
            color={TextColor.TextAlternative}
            variant={TextVariant.BodyMd}
          >
            {rowLabel}
          </Text>
          <Box
            alignItems={BoxAlignItems.Center}
            className="min-w-0 flex-1 justify-end"
            flexDirection={BoxFlexDirection.Row}
            gap={2}
          >
            <Box marginRight={1}>
              <PerpsBalanceAvatar
                provider={destination}
                size={AvatarTokenSize.Sm}
              />
            </Box>
            <Box
              alignItems={BoxAlignItems.Center}
              className="min-w-0 shrink"
              flexDirection={BoxFlexDirection.Row}
              gap={1}
            >
              <Text
                className="shrink"
                color={TextColor.TextDefault}
                ellipsizeMode="tail"
                fontWeight={FontWeight.Medium}
                numberOfLines={1}
                variant={TextVariant.BodyMd}
              >
                {selectedLabel}
              </Text>
              <Text
                accessibilityElementsHidden
                accessible={false}
                className="shrink-0"
                color={TextColor.TextAlternative}
                importantForAccessibility="no"
                variant={TextVariant.BodyMd}
              >
                {`(${selectedBalance})`}
              </Text>
            </Box>
            <Icon
              color={IconColor.IconAlternative}
              name={IconName.ArrowDown}
              size={IconSize.Sm}
            />
          </Box>
        </Box>
      </Pressable>
      {isSheetVisible && (
        <Modal
          visible
          animationType="none"
          transparent
          presentationStyle="overFullScreen"
          onRequestClose={closeSheet}
        >
          <Box className="flex-1">
            <BottomSheet
              ref={sheetRef}
              testID={PerpsReceiveToSelectorsIDs.SHEET}
              onClose={closeSheet}
            >
              <BottomSheetHeader onClose={closeSheet}>
                {rowLabel}
              </BottomSheetHeader>
              <Box className="px-4 pb-2 pt-3">
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  className="uppercase"
                >
                  {strings('confirm.perps_receive_to.section')}
                </Text>
              </Box>
              <Box className="px-4 pb-4" gap={2}>
                {DESTINATIONS.map((option) => {
                  const isSelected = option === destination;
                  return (
                    <ListItemSelect
                      key={option}
                      title={strings(`confirm.perps_receive_to.${option}`)}
                      titleEndAccessory={
                        option === DEFAULT_PERPS_RECEIVE_DESTINATION ? (
                          <Tag severity={TagSeverity.Neutral}>
                            {strings('confirm.perps_receive_to.default')}
                          </Tag>
                        ) : undefined
                      }
                      description={strings(
                        'confirm.perps_receive_to.available',
                        { amount: providerBalance[option] },
                      )}
                      startAccessory={<PerpsBalanceAvatar provider={option} />}
                      endAccessory={
                        <RadioButton
                          isChecked={isSelected}
                          isReadOnly
                          accessible={false}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                          touchableOpacityProps={{
                            accessible: false,
                            accessibilityElementsHidden: true,
                            importantForAccessibility: 'no',
                          }}
                        />
                      }
                      isSelected={isSelected}
                      onPress={() => handleSelect(option)}
                      className={`rounded-xl border bg-muted ${
                        isSelected ? 'border-default' : 'border-transparent'
                      }`}
                      testID={`${PerpsReceiveToSelectorsIDs.OPTION}-${option}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                    />
                  );
                })}
              </Box>
            </BottomSheet>
          </Box>
        </Modal>
      )}
    </>
  );
};

export const PerpsReceiveToRow: React.FC<PerpsReceiveToRowProps> = ({
  destination,
  onDestinationChange,
}) => {
  const transactionMeta = useTransactionMetadataRequest();
  const providerFlagEnabled = useSelector(
    selectPerpsLighterProviderEnabledFlag,
  );

  const isVisible =
    isLighterProviderEnabled() &&
    providerFlagEnabled &&
    hasTransactionType(transactionMeta, [
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
    ]);

  if (!isVisible) {
    return null;
  }

  return (
    <PerpsReceiveToSelect
      destination={destination}
      onDestinationChange={onDestinationChange}
    />
  );
};
