import React, { type RefObject } from 'react';
import {
  BottomSheetFooter,
  BottomSheetHeader,
  Box,
  KeyValueRow,
  Text,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { gaugeRatioThresholds } from '#app/features/Collectibles/Collectibles.constants';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { FlameCounter } from '#app/features/Collectibles/components/FlameCounter';
import {
  Sheet,
  type SheetRef,
} from '#app/features/Collectibles/components/Sheet';
import { getAveragePullsPerEpic } from '#app/features/Collectibles/utils/epicOdds';

const exampleAveragePulls = getAveragePullsPerEpic(0.01);

const examples = [
  { label: strings('collectibles.epic_hunt.below_average'), value: -6 },
  { label: strings('collectibles.epic_hunt.at_average'), value: 0 },
  { label: strings('collectibles.epic_hunt.just_past_average'), value: 1 },
  { label: strings('collectibles.epic_hunt.well_past_average'), value: 6 },
  { label: strings('collectibles.epic_hunt.far_past_average'), value: 50 },
];

export function EpicHuntInfoContent() {
  const { formatNumber } = useFormatters();

  return (
    <Box className="gap-4">
      <Text>{strings('collectibles.epic_hunt.info_ranking')}</Text>

      <Text className="text-alternative">
        {strings('collectibles.epic_hunt.info_independent')}
      </Text>

      <Box>
        {examples.map(({ label, value }) => (
          <KeyValueRow
            key={label}
            className="px-0"
            keyLabel={label}
            value={
              <FlameCounter
                value={(exampleAveragePulls + value) / exampleAveragePulls}
                displayText={formatNumber(value, {
                  signDisplay: 'exceptZero',
                })}
                thresholds={gaugeRatioThresholds}
              />
            }
          />
        ))}
      </Box>
    </Box>
  );
}

interface Props {
  ref: RefObject<SheetRef | null>;
}

export function EpicHuntInfoSheet({ ref }: Props) {
  const close = () => ref.current?.dismiss();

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

      <Box className="mb-4 px-4">
        <EpicHuntInfoContent />
      </Box>

      <BottomSheetFooter
        primaryButtonProps={{
          onPress: close,
          children: strings('collectibles.epic_hunt.got_it'),
        }}
      />
    </Sheet>
  );
}
