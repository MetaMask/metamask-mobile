import React, { useRef, useEffect, useCallback } from 'react';
import {
  BottomSheet,
  BottomSheetRef,
  Icon,
  IconColor,
  IconSize,
  ListItem,
  Spinner,
} from '@metamask/design-system-react-native';
import type { PerpsActionSheetProps } from './PerpsActionSheet.types';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

function PerpsActionSheet<T extends string>({
  isVisible = true,
  onClose,
  title,
  options,
  onSelectAction,
  pendingAction,
  sheetRef: externalSheetRef,
  testID,
}: PerpsActionSheetProps<T>) {
  const isPending = pendingAction !== undefined;
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const internalSheetRef = useRef<BottomSheetRef>(null);
  const sheetRef = externalSheetRef || internalSheetRef;

  useEffect(() => {
    if (isVisible && !externalSheetRef) {
      sheetRef.current?.onOpenBottomSheet();
    }
  }, [isVisible, externalSheetRef, sheetRef]);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet(onClose);
  }, [onClose, sheetRef]);

  const handleActionPress = useCallback(
    (action: T) => {
      onSelectAction(action);
    },
    [onSelectAction],
  );

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={!externalSheetRef ? onClose : undefined}
      onClose={externalSheetRef ? onClose : undefined}
      testID={testID}
    >
      <BottomSheetHeaderGlass isGlass={isGlassHeader} onClose={handleClose}>
        {title}
      </BottomSheetHeaderGlass>
      {options.map((option) => {
        const isPendingOption = option.action === pendingAction;
        return (
          <ListItem
            key={option.action}
            isInteractive
            disabled={isPending}
            accessibilityState={{ disabled: isPending, busy: isPendingOption }}
            className={isPending && !isPendingOption ? 'opacity-50' : undefined}
            avatar={
              <Icon
                name={option.iconName}
                size={IconSize.Md}
                color={IconColor.IconDefault}
              />
            }
            title={option.label}
            description={option.description}
            endAccessory={
              isPendingOption ? (
                <Spinner testID={`${option.testID}-spinner`} />
              ) : undefined
            }
            onPress={() => handleActionPress(option.action)}
            testID={option.testID}
          />
        );
      })}
    </BottomSheet>
  );
}

PerpsActionSheet.displayName = 'PerpsActionSheet';

export default PerpsActionSheet;
