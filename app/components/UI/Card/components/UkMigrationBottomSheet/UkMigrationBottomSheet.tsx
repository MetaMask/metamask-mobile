import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  Text,
  TextVariant,
  Box,
  Button,
  ButtonVariant,
  ButtonSize,
  FontWeight,
  BottomSheet,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import { formatUkMigrationDeadline } from '../../utils/formatUkMigrationDeadline';
import { UkMigrationBottomSheetSelectors } from './UkMigrationBottomSheet.testIds';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { CardProviderIds } from '../../../../../core/Engine/controllers/card-controller/provider-types';
import { useCardUkMigrationState } from '../../hooks/useCardUkMigrationState';
import { useCardUsMigrationState } from '../../hooks/useCardUsMigrationState';
import type { CardModalsNavigationParamList } from '../../types/navigation';
import { useCardUkMigrationUpdateBadge } from '../../hooks/useCardUkMigrationUpdateBadge';
import {
  buildCardMigrationBadgeReasons,
  CardActions,
  CardFlow,
  CardScreens,
  mapUkMigrationPhaseToAnalytics,
  withCardProvider,
} from '../../util/metrics';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

const UK_MIGRATION_STEP_KEYS = [
  'card.uk_migration_bottom_sheet.steps.reverify_identity',
  'card.uk_migration_bottom_sheet.steps.get_new_card_number',
  'card.uk_migration_bottom_sheet.steps.convert_funds_usdc_base',
] as const;

const US_MIGRATION_STEP_KEYS = [
  'card.us_migration_bottom_sheet.steps.reverify_identity',
  'card.us_migration_bottom_sheet.steps.get_new_card_number',
  'card.us_migration_bottom_sheet.steps.fund_money_account',
] as const;

/**
 * UK Card provider migration prompt.
 *
 * Get started closes the sheet and opens Immersve SignUp with
 * `fromMigration: true`. Soft vs forced presentation is owned by Card Home
 * via `useCardUkMigrationState` (clock-aware phase).
 */
const UkMigrationBottomSheet = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const hasTrackedView = useRef(false);
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<
      RouteProp<CardModalsNavigationParamList, 'CardUkMigrationModal'>
    >();
  const market = route.params?.market === 'us' ? 'us' : 'uk';
  const { trackEvent, createEventBuilder } = useAnalytics();
  const ukMigration = useCardUkMigrationState();
  const usMigration = useCardUsMigrationState();
  const {
    state: { deadline, phase },
  } = market === 'us' ? usMigration : ukMigration;
  const cardUpdateBadgeSeverity = useCardUkMigrationUpdateBadge();
  const migrationPhase = mapUkMigrationPhaseToAnalytics(phase);
  const badgeReasons = buildCardMigrationBadgeReasons(
    Boolean(cardUpdateBadgeSeverity),
  );

  const migrationEventProperties = useMemo(
    () =>
      withCardProvider(CardProviderIds.Baanx, {
        flow: CardFlow.MIGRATION,
        ...(migrationPhase ? { migration_phase: migrationPhase } : {}),
        ...(badgeReasons ? { badge_reasons: badgeReasons } : {}),
      }),
    [badgeReasons, migrationPhase],
  );

  const description = useMemo(() => {
    if (market === 'us') {
      return strings('card.us_migration_bottom_sheet.description');
    }
    if (!deadline) {
      return strings('card.uk_migration_bottom_sheet.description_no_deadline');
    }
    return strings('card.uk_migration_bottom_sheet.description', {
      deadline: formatUkMigrationDeadline(deadline, { includeYear: true }),
    });
  }, [deadline, market]);

  useEffect(() => {
    if (hasTrackedView.current) {
      return;
    }
    hasTrackedView.current = true;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CARD_VIEWED)
        .addProperties({
          ...migrationEventProperties,
          screen: CardScreens.MIGRATION_UPDATE_SHEET,
        })
        .build(),
    );
  }, [createEventBuilder, migrationEventProperties, trackEvent]);

  const trackMigrationButton = useCallback(
    (action: CardActions) => {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties({
            ...migrationEventProperties,
            action,
          })
          .build(),
      );
    },
    [createEventBuilder, migrationEventProperties, trackEvent],
  );

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleClose = useCallback(() => {
    trackMigrationButton(CardActions.MIGRATION_SHEET_CLOSE_BUTTON);
    sheetRef.current?.onCloseBottomSheet();
  }, [trackMigrationButton]);

  const handleGetStarted = useCallback(() => {
    trackMigrationButton(CardActions.MIGRATION_SHEET_GET_STARTED_BUTTON);
    sheetRef.current?.onCloseBottomSheet(() => {
      navigation.navigate(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.SIGN_UP,
        params:
          market === 'us'
            ? { fromMigration: true, migrationCountry: 'US' }
            : { fromMigration: true },
      });
    });
  }, [market, navigation, trackMigrationButton]);

  const handleRemindLater = useCallback(() => {
    trackMigrationButton(CardActions.MIGRATION_SHEET_REMIND_ME_LATER_BUTTON);
    sheetRef.current?.onCloseBottomSheet();
  }, [trackMigrationButton]);

  const steps = useMemo(
    () =>
      (market === 'us' ? US_MIGRATION_STEP_KEYS : UK_MIGRATION_STEP_KEYS).map(
        (key, index) => ({
          number: index + 1,
          label: strings(key),
        }),
      ),
    [market],
  );

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      keyboardAvoidingViewEnabled={false}
      testID={UkMigrationBottomSheetSelectors.CONTAINER}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{
          testID: UkMigrationBottomSheetSelectors.CLOSE_BUTTON,
        }}
      >
        <Text
          variant={TextVariant.HeadingSm}
          testID={UkMigrationBottomSheetSelectors.TITLE}
        >
          {strings(
            market === 'us'
              ? 'card.us_migration_bottom_sheet.title'
              : 'card.uk_migration_bottom_sheet.title',
          )}
        </Text>
      </BottomSheetHeaderGlass>

      <Box className="gap-6 px-4 pb-6">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          className="text-alternative"
          testID={UkMigrationBottomSheetSelectors.DESCRIPTION}
        >
          {description}
        </Text>

        <Box className="gap-4" testID={UkMigrationBottomSheetSelectors.STEPS}>
          {steps.map((step) => (
            <Box
              key={step.number}
              className="flex-row items-center gap-3"
              testID={UkMigrationBottomSheetSelectors.step(step.number)}
            >
              <Box className="size-6 items-center justify-center rounded-full bg-icon-default">
                <Text
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Medium}
                  className="text-background-default"
                >
                  {step.number}
                </Text>
              </Box>
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                className="flex-1"
              >
                {step.label}
              </Text>
            </Box>
          ))}
        </Box>

        <Box className="gap-4">
          <Button
            onPress={handleGetStarted}
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            testID={UkMigrationBottomSheetSelectors.GET_STARTED_BUTTON}
          >
            {strings(
              market === 'us'
                ? 'card.us_migration_bottom_sheet.get_started'
                : 'card.uk_migration_bottom_sheet.get_started',
            )}
          </Button>

          <Button
            onPress={handleRemindLater}
            variant={ButtonVariant.Tertiary}
            size={ButtonSize.Lg}
            isFullWidth
            testID={UkMigrationBottomSheetSelectors.REMIND_LATER_BUTTON}
          >
            {strings(
              market === 'us'
                ? 'card.us_migration_bottom_sheet.remind_me_later'
                : 'card.uk_migration_bottom_sheet.remind_me_later',
            )}
          </Button>
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default UkMigrationBottomSheet;
