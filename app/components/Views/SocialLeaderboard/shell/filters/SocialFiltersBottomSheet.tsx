import React, { useCallback, useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonsAlignment,
  ButtonSize,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import {
  fireImpact,
  ImpactMoment,
  playSelection,
} from '../../../../../util/haptics';
import {
  COHORT_LABEL_KEY,
  COHORT_OPTIONS_FOLLOWING,
  COHORT_OPTIONS_LEADERBOARD,
  COHORT_OPTIONS_LIVE,
  MARKET_CAP_RANGE,
  MIN_POSITION_SIZE_LABEL_KEY,
  MIN_POSITION_SIZE_OPTIONS,
  MIN_WIN_RATE_LABEL_KEY,
  MIN_WIN_RATE_OPTIONS,
  POSITION_STATUS_LABEL_KEY,
  POSITION_STATUS_OPTIONS,
  TIMEFRAME_LABEL_KEY,
  TIMEFRAME_OPTIONS,
  TYPE_LABEL_KEY,
  TYPE_OPTIONS,
  VERIFICATION_LABEL_KEY,
  VERIFICATION_OPTIONS,
  VOLUME_24H_RANGE,
} from './filterDefaults';
import {
  SocialFiltersBottomSheetSelectorsIDs,
  getFilterRangeTestId,
} from './SocialFiltersBottomSheet.testIds';
import FilterChipSection, {
  type FilterChipOption,
} from './sections/FilterChipSection';
import FilterRangeSection from './sections/FilterRangeSection';
import type {
  SocialFilterMinPositionSize,
  SocialFilterMinWinRate,
  SocialFilterPositionStatus,
  SocialFilterTimeframe,
  SocialFilterType,
  SocialFilterVerification,
  SocialRangeFilter,
  SocialShellFilters,
  SocialTraderCohort,
} from './types';
import type { SocialShellTab } from '../types';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // Overrides the footer's `flex-1` so Reset is sized by its label and Apply
  // takes the rest. `flexShrink` keeps a longer translation from pushing Apply
  // off the row.
  resetButton: {
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: 'auto',
    paddingLeft: 25,
    paddingRight: 25,
  },
});

export interface SocialFiltersBottomSheetProps {
  /** Tab whose filters are being edited. */
  tab: SocialShellTab;
  /** Current draft state (owned by `useSocialShellFilters`). */
  draft: SocialShellFilters;
  /** Called when the user edits any filter chip/slider. */
  onChange: (patch: Partial<SocialShellFilters>) => void;
  /** Called when the user taps Apply. Commits the draft. */
  onApply: () => void;
  /** Called when the user taps Reset. Restores the draft to defaults. */
  onReset: () => void;
  /** Called when the user dismisses the sheet (backdrop tap, close button). */
  onClose: () => void;
}

const formatMarketCapLabel = (value: SocialRangeFilter) =>
  `$${value.min}B - $${value.max}B`;

const formatVolume24hLabel = (value: SocialRangeFilter) =>
  `$${value.min}M - $${value.max}M`;

const toChipOptions = <T extends string>(
  ids: readonly T[],
  labelKeys: Record<T, string>,
): FilterChipOption<T>[] => ids.map((id) => ({ id, labelKey: labelKeys[id] }));

const TYPE_CHIP_OPTIONS = toChipOptions(TYPE_OPTIONS, TYPE_LABEL_KEY);
const POSITION_STATUS_CHIP_OPTIONS = toChipOptions(
  POSITION_STATUS_OPTIONS,
  POSITION_STATUS_LABEL_KEY,
);
const MIN_WIN_RATE_CHIP_OPTIONS = toChipOptions(
  MIN_WIN_RATE_OPTIONS,
  MIN_WIN_RATE_LABEL_KEY,
);
const MIN_POSITION_SIZE_CHIP_OPTIONS = toChipOptions(
  MIN_POSITION_SIZE_OPTIONS,
  MIN_POSITION_SIZE_LABEL_KEY,
);
const VERIFICATION_CHIP_OPTIONS = toChipOptions(
  VERIFICATION_OPTIONS,
  VERIFICATION_LABEL_KEY,
);
const TIMEFRAME_CHIP_OPTIONS = toChipOptions(
  TIMEFRAME_OPTIONS,
  TIMEFRAME_LABEL_KEY,
);

const cohortOptionsForTab = (tab: SocialShellTab): SocialTraderCohort[] => {
  if (tab === 'leaderboard') {
    return COHORT_OPTIONS_LEADERBOARD;
  }
  if (tab === 'live') {
    return COHORT_OPTIONS_LIVE;
  }
  return COHORT_OPTIONS_FOLLOWING;
};

/**
 * Unified Filters bottom sheet for the Social Bundle V1 shell.
 */
const SocialFiltersBottomSheet: React.FC<SocialFiltersBottomSheetProps> = ({
  tab,
  draft,
  onChange,
  onApply,
  onReset,
  onClose,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { colors } = useTheme();

  const showType = tab !== 'leaderboard';
  const showPositions = tab !== 'leaderboard';
  const showMinWinRate = tab !== 'leaderboard';
  const showMinPositionSize = tab !== 'leaderboard';
  const showTimeframe = tab === 'leaderboard';
  // Market cap is no longer offered on these sheets.
  const showMarketCap = false;
  // TODO: show 24h volume once the feed / live payload (or API) carries token
  // 24h volume so the slider can filter rather than sit as chrome.
  const showVolume24h = false;
  // TODO: show Verification once posts/traders expose a real verified field.
  // The blue check on cards is mocked today.
  const showVerification = false;
  const cohortOptions = cohortOptionsForTab(tab);
  // Traders stays on Leaderboard. Following has only All, and Live no longer
  // offers the section.
  const showTraderCohort = tab === 'leaderboard';

  const handleTypeChange = useCallback(
    (next: string) => onChange({ type: next as SocialFilterType }),
    [onChange],
  );
  const handlePositionStatusChange = useCallback(
    (next: string) =>
      onChange({ positionStatus: next as SocialFilterPositionStatus }),
    [onChange],
  );
  const handleMinWinRateChange = useCallback(
    (next: string) => onChange({ minWinRate: next as SocialFilterMinWinRate }),
    [onChange],
  );
  const handleMinPositionSizeChange = useCallback(
    (next: string) =>
      onChange({ minPositionSize: next as SocialFilterMinPositionSize }),
    [onChange],
  );
  const handleCohortChange = useCallback(
    (next: string) => onChange({ traderCohort: next as SocialTraderCohort }),
    [onChange],
  );
  const handleVerificationChange = useCallback(
    (next: string) =>
      onChange({ verification: next as SocialFilterVerification }),
    [onChange],
  );
  const handleTimeframeChange = useCallback(
    (next: string) => onChange({ timeframe: next as SocialFilterTimeframe }),
    [onChange],
  );
  const handleMarketCapChange = useCallback(
    (next: SocialRangeFilter) => onChange({ marketCap: next }),
    [onChange],
  );
  const handleVolume24hChange = useCallback(
    (next: SocialRangeFilter) => onChange({ volume24h: next }),
    [onChange],
  );

  const cohortOptionObjects = useMemo(
    () => toChipOptions(cohortOptions, COHORT_LABEL_KEY),
    [cohortOptions],
  );

  const applyButtonProps = useMemo(
    () => ({
      children: strings('social_leaderboard.shell.filters.apply'),
      onPress: () => {
        fireImpact(ImpactMoment.PrimaryCTA);
        onApply();
      },
      size: ButtonSize.Lg,
      testID: SocialFiltersBottomSheetSelectorsIDs.APPLY,
    }),
    [onApply],
  );

  const resetButtonProps = useMemo(
    () => ({
      children: strings('social_leaderboard.shell.filters.reset'),
      onPress: () => {
        playSelection().catch(() => undefined);
        onReset();
      },
      size: ButtonSize.Lg,
      style: styles.resetButton,
      testID: SocialFiltersBottomSheetSelectorsIDs.RESET,
    }),
    [onReset],
  );

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <GestureHandlerRootView style={styles.root}>
          <Box className="absolute inset-0">
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.overlay.default },
              ]}
              onPress={onClose}
              accessibilityRole="button"
              testID={SocialFiltersBottomSheetSelectorsIDs.BACKDROP}
            />

            <BottomSheet
              onClose={onClose}
              testID={SocialFiltersBottomSheetSelectorsIDs.SHEET}
            >
              <BottomSheetHeaderGlass
                isGlass={isGlassHeader}
                onClose={onClose}
                closeButtonProps={{
                  testID: SocialFiltersBottomSheetSelectorsIDs.CLOSE_BUTTON,
                }}
              >
                {strings('social_leaderboard.shell.filters.title')}
              </BottomSheetHeaderGlass>

              <ScrollView>
                <Box className="mb-4 px-4 pb-4">
                  {showType ? (
                    <FilterChipSection<SocialFilterType>
                      titleKey="social_leaderboard.shell.filters.section.type"
                      options={TYPE_CHIP_OPTIONS}
                      value={draft.type}
                      onChange={handleTypeChange}
                      testID="social-filters-type"
                    />
                  ) : null}

                  {showPositions ? (
                    <FilterChipSection<SocialFilterPositionStatus>
                      titleKey="social_leaderboard.shell.filters.section.positions"
                      options={POSITION_STATUS_CHIP_OPTIONS}
                      value={draft.positionStatus}
                      onChange={handlePositionStatusChange}
                      testID="social-filters-positions"
                    />
                  ) : null}

                  {showMinWinRate ? (
                    <FilterChipSection<SocialFilterMinWinRate>
                      titleKey="social_leaderboard.shell.filters.section.win_rate"
                      options={MIN_WIN_RATE_CHIP_OPTIONS}
                      value={draft.minWinRate}
                      onChange={handleMinWinRateChange}
                      testID="social-filters-win-rate"
                    />
                  ) : null}

                  {showMinPositionSize ? (
                    <FilterChipSection<SocialFilterMinPositionSize>
                      titleKey="social_leaderboard.shell.filters.section.position_size"
                      options={MIN_POSITION_SIZE_CHIP_OPTIONS}
                      value={draft.minPositionSize}
                      onChange={handleMinPositionSizeChange}
                      testID="social-filters-position-size"
                    />
                  ) : null}

                  {showVerification ? (
                    <FilterChipSection<SocialFilterVerification>
                      titleKey="social_leaderboard.shell.filters.section.verification"
                      options={VERIFICATION_CHIP_OPTIONS}
                      value={draft.verification}
                      onChange={handleVerificationChange}
                      testID="social-filters-verification"
                    />
                  ) : null}

                  {showTraderCohort ? (
                    <FilterChipSection<SocialTraderCohort>
                      titleKey="social_leaderboard.shell.filters.section.trader_cohort"
                      options={cohortOptionObjects}
                      value={draft.traderCohort}
                      onChange={handleCohortChange}
                      testID="social-filters-cohort"
                    />
                  ) : null}

                  {showTimeframe ? (
                    <FilterChipSection<SocialFilterTimeframe>
                      titleKey="social_leaderboard.shell.filters.section.timeframe"
                      options={TIMEFRAME_CHIP_OPTIONS}
                      value={draft.timeframe}
                      onChange={handleTimeframeChange}
                      testID="social-filters-timeframe"
                    />
                  ) : null}

                  {showMarketCap ? (
                    <FilterRangeSection
                      titleKey="social_leaderboard.shell.filters.section.market_cap"
                      minimumValue={MARKET_CAP_RANGE.min}
                      maximumValue={MARKET_CAP_RANGE.max}
                      value={draft.marketCap}
                      onValueChange={handleMarketCapChange}
                      formatLabel={formatMarketCapLabel}
                      testID={getFilterRangeTestId('market_cap')}
                    />
                  ) : null}

                  {showVolume24h ? (
                    <FilterRangeSection
                      titleKey="social_leaderboard.shell.filters.section.volume_24h"
                      minimumValue={VOLUME_24H_RANGE.min}
                      maximumValue={VOLUME_24H_RANGE.max}
                      value={draft.volume24h}
                      onValueChange={handleVolume24hChange}
                      formatLabel={formatVolume24hLabel}
                      testID={getFilterRangeTestId('volume_24h')}
                    />
                  ) : null}
                </Box>
              </ScrollView>

              <BottomSheetFooter
                buttonsAlignment={ButtonsAlignment.Horizontal}
                secondaryButtonProps={resetButtonProps}
                primaryButtonProps={applyButtonProps}
              />
            </BottomSheet>
          </Box>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
};

export default SocialFiltersBottomSheet;
