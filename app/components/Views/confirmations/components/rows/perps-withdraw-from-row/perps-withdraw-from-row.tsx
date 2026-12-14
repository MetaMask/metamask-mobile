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
import { PerpsWithdrawFromSelectorsIDs } from '../../../ConfirmationView.testIds';
import { useConfirmationFirstFrame } from '../../../context/confirmation-first-frame-context';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { formatPerpsBalanceText } from '../../../utils/perps-balance-display';
import { PerpsBalanceAvatar } from '../../perps-confirmations/perps-balance-avatar';
import { PerpsSelectRow } from '../perps-select-row';
import { usePerpsProviderBalance } from '../usePerpsProviderBalance';

export type PerpsWithdrawSource = PerpsProviderType;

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
  const firstFrame = useConfirmationFirstFrame();
  const isFirstFrameComplete = !firstFrame || firstFrame.isFirstFrameComplete;
  const sheetRef = useRef<BottomSheetRef>(null);
  const [isSheetVisible, setIsSheetVisible] = useState(false);
  const providerBalance = usePerpsProviderBalance({
    enableLighterFallback:
      source === 'lighter' || isSheetVisible || isFirstFrameComplete,
  });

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
  const selectedBalanceText = formatPerpsBalanceText(providerBalance[source], {
    fallback: '--',
  });

  return (
    <>
      <PerpsSelectRow
        balance={selectedBalanceText}
        label={rowLabel}
        onPress={() => setIsSheetVisible(true)}
        provider={source}
        testID={PerpsWithdrawFromSelectorsIDs.ROW}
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
                  const description = formatPerpsBalanceText(
                    providerBalance[option],
                    {
                      fallback: '--',
                      formatAvailable: (amount) =>
                        strings('confirm.perps_withdraw_from.available', {
                          amount,
                        }),
                    },
                  );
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
