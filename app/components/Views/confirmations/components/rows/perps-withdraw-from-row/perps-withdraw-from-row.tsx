import React, { useCallback, useRef, useState } from 'react';
import { Modal } from 'react-native';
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
  KeyValueSelect,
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
import { PerpsWithdrawFromSelectorsIDs } from '../../../ConfirmationView.testIds';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { usePerpsProviderBalance } from '../usePerpsProviderBalance';
import { PerpsBalanceAvatar } from '../../perps-confirmations/perps-balance-avatar';

export type PerpsWithdrawSource = 'hyperliquid' | 'lighter';

const SOURCES: PerpsWithdrawSource[] = ['hyperliquid', 'lighter'];

export const DEFAULT_PERPS_WITHDRAW_SOURCE: PerpsWithdrawSource = 'hyperliquid';

interface PerpsWithdrawFromRowProps {
  source: PerpsWithdrawSource;
  onSourceChange: (source: PerpsWithdrawSource) => void;
}

// The balance hook needs `PerpsStreamProvider`, which only the Perps stack
// mounts, so it must not run on custom-amount screens where the row is hidden.
const PerpsWithdrawFromSelect: React.FC<PerpsWithdrawFromRowProps> = ({
  source,
  onSourceChange,
}) => {
  const providerBalance = usePerpsProviderBalance();
  const sheetRef = useRef<BottomSheetRef>(null);
  const [isSheetVisible, setIsSheetVisible] = useState(false);

  const closeSheet = useCallback(() => {
    setIsSheetVisible(false);
  }, []);

  const handleSelect = useCallback(
    (next: PerpsWithdrawSource) => {
      onSourceChange(next);
      sheetRef.current?.onCloseBottomSheet();
      setIsSheetVisible(false);
    },
    [onSourceChange],
  );

  const rowLabel = strings('confirm.label.from');
  const selectedLabel = strings(`confirm.perps_withdraw_from.${source}`);
  const selectedBalance = providerBalance[source];

  return (
    <>
      <Box className="-mx-2">
        <KeyValueSelect
          accessibilityLabel={`${rowLabel}, ${selectedLabel}, ${selectedBalance}`}
          keyLabel={rowLabel}
          onPress={() => setIsSheetVisible(true)}
          selectButtonProps={{}}
          testID={PerpsWithdrawFromSelectorsIDs.ROW}
          value={selectedLabel}
          valueStartAccessory={
            <PerpsBalanceAvatar provider={source} size={AvatarTokenSize.Sm} />
          }
        />
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="self-end pr-4"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {`(${selectedBalance})`}
        </Text>
      </Box>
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
              testID={PerpsWithdrawFromSelectorsIDs.SHEET}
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
                  {strings('confirm.perps_withdraw_from.section')}
                </Text>
              </Box>
              <Box className="px-4 pb-4" gap={2}>
                {SOURCES.map((option) => {
                  const isSelected = option === source;
                  return (
                    <ListItemSelect
                      key={option}
                      title={strings(`confirm.perps_withdraw_from.${option}`)}
                      titleEndAccessory={
                        option === DEFAULT_PERPS_WITHDRAW_SOURCE ? (
                          <Tag severity={TagSeverity.Neutral}>
                            {strings('confirm.perps_withdraw_from.default')}
                          </Tag>
                        ) : undefined
                      }
                      description={
                        providerBalance[option] ===
                        strings('transactions.unavailable')
                          ? strings('transactions.unavailable')
                          : strings('confirm.perps_withdraw_from.available', {
                              amount: providerBalance[option],
                            })
                      }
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
                      testID={`${PerpsWithdrawFromSelectorsIDs.OPTION}-${option}`}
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

/**
 * From selector on the Perps withdraw amount screen. Choosing a source is
 * local UI: it does not write Redux, call a controller, or change the
 * withdrawal request.
 */
export const PerpsWithdrawFromRow: React.FC<PerpsWithdrawFromRowProps> = ({
  source,
  onSourceChange,
}) => {
  const transactionMeta = useTransactionMetadataRequest();
  const providerFlagEnabled = useSelector(
    selectPerpsLighterProviderEnabledFlag,
  );

  const isVisible =
    isLighterProviderEnabled() &&
    providerFlagEnabled &&
    hasTransactionType(transactionMeta, [
      TransactionType.perpsWithdraw,
      TransactionType.perpsLighterWithdraw,
    ]);

  if (!isVisible) {
    return null;
  }

  return (
    <PerpsWithdrawFromSelect source={source} onSourceChange={onSourceChange} />
  );
};
