import React, { useCallback, useRef, useState } from 'react';
import { Modal } from 'react-native';
import { useSelector } from 'react-redux';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import type { PerpsProviderType } from '@metamask/perps-controller';
import {
  BottomSheet,
  BottomSheetHeader,
  Box,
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
import { useConfirmationFirstFrame } from '../../../context/confirmation-first-frame-context';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { formatPerpsBalanceText } from '../../../utils/perps-balance-display';
import { PerpsBalanceAvatar } from '../../perps-confirmations/perps-balance-avatar';
import { PerpsSelectRow } from '../perps-select-row';
import { usePerpsProviderBalance } from '../usePerpsProviderBalance';

export type PerpsReceiveDestination = PerpsProviderType;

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
  const firstFrame = useConfirmationFirstFrame();
  const isFirstFrameComplete = !firstFrame || firstFrame.isFirstFrameComplete;
  const sheetRef = useRef<BottomSheetRef>(null);
  const [isSheetVisible, setIsSheetVisible] = useState(false);
  const providerBalance = usePerpsProviderBalance({
    enableLighterFallback:
      destination === 'lighter' || isSheetVisible || isFirstFrameComplete,
  });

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
  const selectedBalanceText = formatPerpsBalanceText(
    providerBalance[destination],
    { fallback: '--' },
  );

  return (
    <>
      <PerpsSelectRow
        balance={selectedBalanceText}
        label={rowLabel}
        onPress={() => setIsSheetVisible(true)}
        provider={destination}
        testID={PerpsReceiveToSelectorsIDs.ROW}
        valueLabel={selectedLabel}
      />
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
                  const description = formatPerpsBalanceText(
                    providerBalance[option],
                    {
                      fallback: '--',
                      formatAvailable: (amount) =>
                        strings('confirm.perps_receive_to.available', {
                          amount,
                        }),
                    },
                  );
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
                      description={description}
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
