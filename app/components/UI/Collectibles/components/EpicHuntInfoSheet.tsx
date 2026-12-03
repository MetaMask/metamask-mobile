import React, { type RefObject } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import {
  BottomSheetFooter,
  BottomSheetHeader,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  KeyValueRow,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { Sheet, type SheetRef } from './Sheet';

interface Props {
  ref: RefObject<SheetRef | null>;
}

export function EpicHuntInfoSheet({ ref }: Props) {
  const close = () => ref.current?.dismiss();
  const { height } = useWindowDimensions();
  const { formatNumber } = useFormatters();

  const examples = [
    { label: strings('collectibles.epic_hunt.below_average'), value: -6 },
    { label: strings('collectibles.epic_hunt.at_average'), value: 0 },
    { label: strings('collectibles.epic_hunt.just_past_average'), value: 1 },
    { label: strings('collectibles.epic_hunt.well_past_average'), value: 6 },
    { label: strings('collectibles.epic_hunt.far_past_average'), value: 16 },
  ];

  return (
    <Sheet ref={ref} testID={collectiblesTestIds.epicHuntInfoSheet}>
      <BottomSheetHeader
        onClose={close}
        closeButtonProps={{
          testID: collectiblesTestIds.epicHuntInfoClose,
        }}
      >
        {strings('collectibles.epic_hunt.how_it_works')}
      </BottomSheetHeader>

      <Box className="gap-4 px-4 pb-6">
        <Text variant={TextVariant.BodyMd}>
          {strings('collectibles.epic_hunt.info_ranking')}
        </Text>

        <Text variant={TextVariant.BodyMd}>
          {strings('collectibles.epic_hunt.info_independent')}
        </Text>

        <Box>
          {examples.map(({ label, value }) => {
            const color =
              value < 0
                ? TextColor.TextAlternative
                : value >= 6
                  ? TextColor.ErrorDefault
                  : TextColor.WarningDefault;

            return (
              <KeyValueRow
                key={label}
                className="px-0"
                keyLabel={label}
                keyTextProps={{ fontWeight: FontWeight.Regular }}
                value={formatNumber(value, { signDisplay: 'exceptZero' })}
                valueTextProps={{ color, fontWeight: FontWeight.Regular }}
                valueStartAccessory={
                  value >= 0 ? (
                    <Icon
                      name={IconName.Fire}
                      size={IconSize.Sm}
                      color={
                        value >= 6
                          ? IconColor.ErrorDefault
                          : IconColor.WarningDefault
                      }
                    />
                  ) : undefined
                }
              />
            );
          })}
        </Box>

        <BottomSheetFooter
          primaryButtonProps={{
            onPress: close,
            children: strings('collectibles.epic_hunt.got_it'),
          }}
          className="px-0"
        />
      </Box>
    </Sheet>
  );
}
