import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  BottomSheet,
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  Text,
  TextVariant,
  FontWeight,
  Checkbox,
  Button,
  ButtonVariant,
  ButtonSize,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import {
  createNavigationDetails,
  useParams,
} from '../../../../util/navigation/navUtils';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import { useTheme } from '../../../../util/theme';
import { getMAOptions } from './indicatorRegistry';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

export interface MAPickerSheetParams {
  selectedMAs?: string[];
  onDone?: (selected: string[]) => void;
}

export const createMAPickerNavDetails =
  createNavigationDetails<MAPickerSheetParams>(
    Routes.MODAL.ROOT_MODAL_FLOW,
    Routes.SHEET.MA_PICKER,
  );

export interface MAPickerProps extends MAPickerSheetParams {
  /** Called when the sheet finishes closing. */
  onClose?: () => void;
  /** Called when the sheet closes. The route passes this to pop itself. */
  goBack?: () => void;
}

/** Props-driven picker. Renders in place, so it works without navigation. */
export const MAPicker = ({
  selectedMAs,
  onDone,
  onClose,
  goBack,
}: MAPickerProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const tw = useTailwind();
  const { themeAppearance } = useTheme();
  const maOptions = useMemo(
    () => getMAOptions(themeAppearance),
    [themeAppearance],
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(selectedMAs ?? []),
  );

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleDone = useCallback(() => {
    onDone?.([...selected]);
    sheetRef.current?.onCloseBottomSheet();
  }, [onDone, selected]);

  const handleToggle = useCallback((label: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }, []);

  return (
    <BottomSheet ref={sheetRef} goBack={goBack} onClose={onClose}>
      <BottomSheetHeaderGlass isGlass={isGlassHeader} onClose={handleClose}>
        {strings('asset_overview.ma_picker_title')}
      </BottomSheetHeaderGlass>
      <Box>
        {maOptions.map(({ label, color }) => {
          const isSelected = selected.has(label);
          return (
            <Pressable
              key={label}
              style={({ pressed }) =>
                tw.style(
                  'flex-row items-center justify-between px-4 py-4',
                  pressed && 'opacity-70',
                )
              }
              onPress={() => handleToggle(label)}
              accessibilityRole="checkbox"
              accessibilityLabel={label}
              accessibilityState={{ checked: isSelected }}
            >
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
              >
                <View
                  style={[
                    tw.style('w-2 h-2 rounded-full mr-3'),
                    { backgroundColor: color },
                  ]}
                />
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Regular}
                  className="text-text-default"
                >
                  {label}
                </Text>
              </Box>
              <Checkbox
                isSelected={isSelected}
                onChange={() => handleToggle(label)}
                accessibilityLabel={label}
              />
            </Pressable>
          );
        })}
      </Box>
      <Box className="px-4 pb-4 pt-2">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={handleDone}
          isFullWidth
        >
          {strings('asset_overview.done')}
        </Button>
      </Box>
    </BottomSheet>
  );
};

const MAPickerSheet = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const params = useParams<MAPickerSheetParams>();
  return <MAPicker {...params} goBack={() => navigation.goBack()} />;
};

export default MAPickerSheet;
