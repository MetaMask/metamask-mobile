import React, { useCallback, useMemo } from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FilterButton,
  FilterButtonGroup,
  FilterButtonSize,
  FilterButtonVariant,
  SelectButton,
  SelectButtonSize,
  SelectButtonVariant,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { CandlePeriod, CANDLE_PERIODS } from '@metamask/perps-controller';
import { getCandlePeriodSelectorSelectors } from './testIds';

export interface CandlePeriodOption {
  label: string;
  value: CandlePeriod;
}

export const DEFAULT_CANDLE_PERIODS = [
  { label: '1m', value: CandlePeriod.OneMinute },
  { label: '5m', value: CandlePeriod.FiveMinutes },
  { label: '15m', value: CandlePeriod.FifteenMinutes },
  { label: '1h', value: CandlePeriod.OneHour },
  { label: '1d', value: CandlePeriod.OneDay },
] as const satisfies readonly CandlePeriodOption[];

/**
 * Additional labels for candle-period values not present in
 * `@metamask/perps-controller`'s CANDLE_PERIODS list. Keep entries here rather
 * than lowercasing the comparison, because CandlePeriod values are
 * case-sensitive (e.g. `1m` = one minute, `1M` = one month).
 */
const EXTRA_CANDLE_PERIOD_LABELS: Readonly<Record<string, string>> = {
  [CandlePeriod.OneMonth]: '1M',
};

/**
 * Resolves a display label for a `CandlePeriod` value. Uses case-sensitive
 * matching to distinguish `1m` (minute) from `1M` (month). Falls back to the
 * raw period string if no label is registered.
 */
export const getCandlePeriodLabel = (period: CandlePeriod | string): string => {
  if (!period) return period;
  const known = CANDLE_PERIODS.find((p) => p.value === period);
  if (known) return known.label;
  const extra = EXTRA_CANDLE_PERIOD_LABELS[period];
  if (extra) return extra;
  return period;
};

const DEFAULT_ROOT_CLASS_NAME = 'w-full items-center py-3';
const DEFAULT_GROUP_CLASS_NAME = 'gap-1 grow justify-center';

interface CandlePeriodSelectorProps {
  selectedPeriod: CandlePeriod | string;
  onPeriodChange?: (period: CandlePeriod) => void;
  onMorePress?: () => void;
  visiblePeriods?: readonly CandlePeriodOption[];
  /** Tailwind classes for the root. Replaces the default `w-full items-center py-3`. */
  className?: string;
  /** @deprecated Use `className` instead. */
  twClassName?: string;
  /** Tailwind classes for the button group. Replaces the default `gap-1 grow justify-center`. */
  groupClassName?: string;
  /** @deprecated Use `groupClassName` instead. */
  groupTwClassName?: string;
  filterVariant?: FilterButtonVariant;
  /** Tailwind classes for each period button. */
  periodButtonClassName?: string;
  /** @deprecated Use `periodButtonClassName` instead. */
  periodButtonTwClassName?: string;
  /** Tailwind classes for the `More` button. */
  moreButtonClassName?: string;
  /** @deprecated Use `moreButtonClassName` instead. */
  moreButtonTwClassName?: string;
  textVariant?: TextVariant;
  /**
   * Lays the periods out in a non-scrolling row where they share the available
   * width equally, leaving the `More` button at its intrinsic width.
   *
   * The default scrolling layout cannot do this: its horizontal `ScrollView`
   * measures content with an unbounded width, so flexible children have no
   * free space to grow into and always hug their labels. Use this only when
   * `visiblePeriods` is known to fit the available width.
   */
  fillWidth?: boolean;
  testID?: string;
}

const CandlePeriodSelector: React.FC<CandlePeriodSelectorProps> = ({
  selectedPeriod,
  onPeriodChange,
  onMorePress,
  visiblePeriods = DEFAULT_CANDLE_PERIODS,
  className,
  twClassName,
  groupClassName,
  groupTwClassName,
  filterVariant = FilterButtonVariant.Primary,
  periodButtonClassName,
  periodButtonTwClassName,
  moreButtonClassName,
  moreButtonTwClassName,
  textVariant,
  fillWidth = false,
  testID,
}) => {
  // `className` wins over the deprecated `twClassName` props.
  const rootClassName = className ?? twClassName ?? DEFAULT_ROOT_CLASS_NAME;
  const groupClasses =
    groupClassName ?? groupTwClassName ?? DEFAULT_GROUP_CLASS_NAME;
  const periodButtonClasses = periodButtonClassName ?? periodButtonTwClassName;
  const moreButtonClasses = moreButtonClassName ?? moreButtonTwClassName;

  const isMorePeriodSelected = !visiblePeriods.some(
    (period) => period.value === selectedPeriod,
  );

  const groupValue = useMemo(() => {
    if (isMorePeriodSelected) return '';
    return (
      visiblePeriods.find((period) => period.value === selectedPeriod)?.value ??
      ''
    );
  }, [isMorePeriodSelected, selectedPeriod, visiblePeriods]);

  const handleFilterChange = useCallback(
    (value: string) => {
      onPeriodChange?.(value as CandlePeriod);
    },
    [onPeriodChange],
  );

  const moreButtonValue = isMorePeriodSelected
    ? getCandlePeriodLabel(selectedPeriod)
    : null;

  const periodButtons = visiblePeriods.map((period) => (
    <FilterButton
      key={period.value}
      // Selection is driven by the surrounding group unless the periods are
      // laid out without it.
      {...(fillWidth
        ? {
            isSelected: period.value === selectedPeriod,
            variant: filterVariant,
            onPress: () => onPeriodChange?.(period.value),
            accessibilityState: {
              selected: period.value === selectedPeriod,
            },
          }
        : { value: period.value })}
      size={FilterButtonSize.Sm}
      className={
        fillWidth
          ? `min-w-0 flex-1 ${periodButtonClasses ?? ''}`.trim()
          : periodButtonClasses
      }
      textProps={
        fillWidth || textVariant
          ? {
              ...(textVariant ? { variant: textVariant } : {}),
              // Equal-width chips clip longer labels (`15min` → `15mi`).
              // Scale the label down instead of cutting the unit off.
              ...(fillWidth
                ? {
                    adjustsFontSizeToFit: true,
                    minimumFontScale: 0.7,
                    numberOfLines: 1,
                  }
                : {}),
            }
          : undefined
      }
      testID={
        testID
          ? getCandlePeriodSelectorSelectors.periodButton(testID, period.value)
          : undefined
      }
    >
      {period.label}
    </FilterButton>
  ));

  const moreButton = (
    <SelectButton
      placeholder={strings('perps.chart.candle_period_selector.show_more')}
      value={moreButtonValue}
      variant={
        isMorePeriodSelected
          ? SelectButtonVariant.Primary
          : SelectButtonVariant.Tertiary
      }
      size={SelectButtonSize.Sm}
      className={
        fillWidth
          ? `shrink-0 ${moreButtonClasses ?? ''}`.trim()
          : moreButtonClasses
      }
      textProps={textVariant ? { variant: textVariant } : undefined}
      onPress={onMorePress}
      testID={
        testID ? getCandlePeriodSelectorSelectors.moreButton(testID) : undefined
      }
    />
  );

  return (
    <Box className={rootClassName} testID={testID}>
      {fillWidth ? (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className={groupClasses}
          testID={
            testID ? getCandlePeriodSelectorSelectors.group(testID) : undefined
          }
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="min-w-0 flex-1 gap-2"
          >
            {periodButtons}
          </Box>
          {moreButton}
        </Box>
      ) : (
        <FilterButtonGroup
          value={groupValue}
          onChange={handleFilterChange}
          variant={filterVariant}
          className={groupClasses}
          testID={
            testID ? getCandlePeriodSelectorSelectors.group(testID) : undefined
          }
        >
          {periodButtons}
          {moreButton}
        </FilterButtonGroup>
      )}
    </Box>
  );
};

export default CandlePeriodSelector;
