import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable } from 'react-native';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  Button,
  ButtonVariant,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Skeleton,
  Spinner,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import MoneySectionHeader from '../MoneySectionHeader';
import MoneyCardTiltAnimation from '../MoneyCardTiltAnimation';
import { MoneyMetaMaskCardTestIds } from './MoneyMetaMaskCard.testIds';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useSelector } from 'react-redux';
import { selectCardActiveProviderId } from '../../../../../selectors/cardController';
import {
  CardActions,
  CardEntryPoint,
  CardScreens,
  withCardProvider,
} from '../../../Card/util/metrics';

import { FLAT_BANNER_ALERT_STYLE } from '../../../shared/flatBannerAlertStyle';
import {
  MoneyMetaMaskCardMode,
  type MoneyCardSetupView,
} from '../../utils/moneyMetaMaskCardMode';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

interface MoneyMetaMaskCardProps {
  /**
   * 'upsell' (default): virtual/metal card rows.
   * 'link': card-linking CTA layout.
   * 'manage': cardholder management layout with available balance and metal upsell.
   * 'setup': unfinished card setup.
   */
  mode?: MoneyMetaMaskCardMode;
  onGetNowPress: () => void;
  /** Called when the "Link card" button is pressed (link mode only). */
  onLinkPress?: () => void;
  /** When true, disables link-mode press handlers. */
  isLinkDisabled?: boolean;
  /** Called when the "Manage" button is pressed (manage mode only). */
  onManagePress?: () => void;
  /** Called when the "Log in" button is pressed (sign_in mode only). */
  onSignInPress?: () => void;
  setupView?: MoneyCardSetupView;
  onSetupContinuePress?: () => void;
  /** True while a Money account funding approval is running in the background. */
  isSetupContinueLoading?: boolean;
  onHeaderPress?: (mode: MoneyMetaMaskCardMode) => void;
  /**
   * Whether the user holds a Metal card. When true, link/manage layouts use the
   * Metal card image.
   */
  showMetalCard?: boolean;
  /** User's available card balance (manage mode only). */
  cardBalance?: string;
  /**
   * When true, the spendable amount is still being read. Manage mode shows a
   * skeleton instead of a balance.
   */
  isBalanceLoading?: boolean;
  /** Whether the available card balance should be masked (manage mode only). */
  privacyMode?: boolean;
  /**
   * When true, the real-time balance could not be retrieved, so the available
   * balance is the last known value and is rendered muted (manage mode only).
   */
  isBalanceStale?: boolean;
  /**
   * Live vault APY used to interpolate the link-mode subtitle and the APY
   * bullet. When `undefined`, the component falls back to APY-less copy
   * (drops the APY clause from the subtitle and omits the APY bullet).
   */
  apy?: number;
  analyticsScreen?: CardScreens | string;
  analyticsEntryPoint?: CardEntryPoint;
  analyticsFlow?: string;
  analyticsCardState?: string;
  analyticsReady?: boolean;
  /**
   * Link mode only: when true, the card image is omitted and the bullets are
   * stacked vertically. Used by Card Home where the card image is already
   * shown elsewhere on the screen.
   */
  hideCardImage?: boolean;
}

const CardRow = ({
  isMetalCard,
  cardName,
  testID,
}: {
  isMetalCard: boolean;
  cardName: string;
  testID: string;
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    justifyContent={BoxJustifyContent.Between}
    alignItems={BoxAlignItems.Center}
    testID={testID}
    twClassName="pt-3"
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      twClassName="gap-4"
    >
      <MoneyCardTiltAnimation isMetalCard={isMetalCard} />
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {cardName}
      </Text>
    </Box>
  </Box>
);

const CheckBullet = ({ text, testID }: { text: string; testID: string }) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    twClassName="self-start gap-1"
    testID={testID}
  >
    <Icon
      name={IconName.Check}
      size={IconSize.Sm}
      color={IconColor.SuccessDefault}
    />
    <Text
      variant={TextVariant.BodySm}
      fontWeight={FontWeight.Medium}
      color={TextColor.SuccessDefault}
    >
      {text}
    </Text>
  </Box>
);

const LinkContent = ({
  showMetalCard,
  apy,
  hideCardImage,
}: {
  showMetalCard: boolean;
  apy: number | undefined;
  hideCardImage: boolean;
}) => {
  const hasApy = apy !== undefined;
  const subtitle = hasApy
    ? strings('money.metamask_card.link_subtitle', { apy })
    : strings('money.metamask_card.link_subtitle_no_apy');
  const apyBullet = hasApy ? (
    <CheckBullet
      text={strings('money.metamask_card.link_bullet_apy', { apy })}
      testID={MoneyMetaMaskCardTestIds.LINK_BULLET_APY}
    />
  ) : null;

  return (
    <Box twClassName="gap-6">
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        testID={MoneyMetaMaskCardTestIds.LINK_SUBTITLE}
      >
        {subtitle}
      </Text>
      {hideCardImage ? (
        apyBullet ? (
          <Box
            twClassName="gap-2"
            testID={MoneyMetaMaskCardTestIds.LINK_CONTAINER}
          >
            {apyBullet}
          </Box>
        ) : null
      ) : (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          twClassName="gap-4"
          testID={MoneyMetaMaskCardTestIds.LINK_CONTAINER}
        >
          <MoneyCardTiltAnimation
            isMetalCard={showMetalCard}
            testID={MoneyMetaMaskCardTestIds.LINK_CARD_IMAGE}
          />
          {apyBullet ? (
            <Box twClassName="gap-2 flex-1 justify-center">{apyBullet}</Box>
          ) : null}
        </Box>
      )}
    </Box>
  );
};

const ManageContent = ({
  cardBalance,
  isBalanceLoading,
  isBalanceStale,
  showMetalCard,
  privacyMode,
}: {
  cardBalance: string;
  isBalanceLoading: boolean;
  isBalanceStale: boolean;
  showMetalCard: boolean;
  privacyMode: boolean;
}) => (
  <Box twClassName="gap-7" testID={MoneyMetaMaskCardTestIds.MANAGE_CONTAINER}>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      twClassName="pt-3 gap-3"
      testID={MoneyMetaMaskCardTestIds.MANAGE_BALANCE_ROW}
    >
      <MoneyCardTiltAnimation isMetalCard={showMetalCard} />
      <Box alignItems={BoxAlignItems.End} twClassName="gap-1 flex-1">
        {isBalanceLoading ? (
          <Skeleton
            height={24}
            width={100}
            testID={MoneyMetaMaskCardTestIds.MANAGE_BALANCE_SKELETON}
          />
        ) : (
          <SensitiveText
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={
              isBalanceStale ? TextColor.TextAlternative : TextColor.TextDefault
            }
            isHidden={privacyMode}
            length={SensitiveTextLength.Medium}
            testID={MoneyMetaMaskCardTestIds.MANAGE_BALANCE}
          >
            {cardBalance}
          </SensitiveText>
        )}
      </Box>
    </Box>
  </Box>
);

const HEADER_TITLE_KEY_BY_MODE = {
  upsell: 'money.metamask_card.upsell_title',
  link: 'money.metamask_card.link_title',
  manage: 'money.metamask_card.title',
  verifying: 'money.metamask_card.title',
  loading: 'money.metamask_card.title',
  setup: 'money.metamask_card.title',
  sign_in: 'money.metamask_card.title',
} as const satisfies Record<MoneyMetaMaskCardMode, string>;

/**
 * Copy for each pending setup state. The section keeps the default card row
 * (card art + two lines) and only swaps the copy, instead of a banner.
 */
const getSetupCopy = (
  setupView: Exclude<MoneyCardSetupView, { kind: 'reconciling' }>,
): { title: string; description: string } => {
  switch (setupView.kind) {
    case 'kyc_under_review':
      return {
        title: strings('money.metamask_card.setup.reviewing_title'),
        description: strings('money.metamask_card.setup.reviewing_description'),
      };
    case 'provisioning':
      return {
        title: strings('money.metamask_card.setup.creating_title'),
        description: strings('money.metamask_card.setup.creating_description'),
      };
    case 'kyc_reverify':
      return {
        title: strings('money.metamask_card.setup.reverify_kyc_title'),
        description: strings(
          'money.metamask_card.setup.reverify_kyc_description',
        ),
      };
    default:
      // Only the identity step has its own row copy so far. Other steps
      // reuse the generic setup copy until they get their own lines.
      if (setupView.step === 'kyc') {
        return {
          title: strings('money.metamask_card.setup.finish_kyc_title'),
          description: strings(
            'money.metamask_card.setup.finish_kyc_description',
          ),
        };
      }
      return {
        title: strings(
          setupView.step === 'rejected'
            ? 'card.card_home.messages.setup_incomplete.rejected_title'
            : 'card.card_home.messages.setup_incomplete.title',
        ),
        description: strings(
          `card.card_home.messages.setup_incomplete.descriptions.${setupView.step}`,
        ),
      };
  }
};

const SetupContent = ({
  setupView,
  showMetalCard,
}: {
  setupView: MoneyCardSetupView;
  showMetalCard: boolean;
}) => {
  if (setupView.kind === 'reconciling') {
    return (
      <Box
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        twClassName="py-3"
        testID={MoneyMetaMaskCardTestIds.SETUP_SPINNER}
      >
        <Spinner spinnerIconProps={{ size: IconSize.Lg }} />
      </Box>
    );
  }

  const { title, description } = getSetupCopy(setupView);

  return (
    <Box testID={MoneyMetaMaskCardTestIds.SETUP_CONTAINER}>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        twClassName="pt-3 gap-4"
      >
        {/* Muted while pending so the card doesn't read as ready to use. */}
        <Box
          twClassName="opacity-50"
          testID={MoneyMetaMaskCardTestIds.SETUP_CARD_ART}
        >
          <MoneyCardTiltAnimation isMetalCard={showMetalCard} />
        </Box>
        <Box twClassName="gap-1 flex-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            testID={MoneyMetaMaskCardTestIds.SETUP_TITLE}
          >
            {title}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextAlternative}
            testID={MoneyMetaMaskCardTestIds.SETUP_DESCRIPTION}
          >
            {description}
          </Text>
        </Box>
      </Box>
    </Box>
  );
};

const SignInContent = () => (
  <Box testID={MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER}>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      twClassName="pt-3 gap-4"
    >
      <Box testID={MoneyMetaMaskCardTestIds.SIGN_IN_CARD_ART}>
        <MoneyCardTiltAnimation isMetalCard={false} />
      </Box>
      <Box twClassName="gap-1 flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          testID={MoneyMetaMaskCardTestIds.SIGN_IN_PROMPT}
        >
          {strings('money.metamask_card.sign_in_prompt')}
        </Text>
      </Box>
    </Box>
  </Box>
);

const MoneyMetaMaskCard = ({
  mode = 'upsell',
  onGetNowPress,
  onLinkPress,
  onManagePress,
  onSignInPress,
  onSetupContinuePress,
  setupView,
  isSetupContinueLoading = false,
  onHeaderPress,
  showMetalCard = false,
  isLinkDisabled = false,
  cardBalance,
  isBalanceLoading = false,
  isBalanceStale = false,
  privacyMode = false,
  apy,
  hideCardImage = false,
  analyticsScreen,
  analyticsEntryPoint,
  analyticsFlow,
  analyticsCardState,
  analyticsReady = true,
}: MoneyMetaMaskCardProps) => {
  const { trackEvent, createEventBuilder } = useAnalytics();
  const activeProviderId = useSelector(selectCardActiveProviderId);
  const hasTrackedViewRef = useRef(false);
  const cardType = showMetalCard ? 'metal' : 'virtual';

  const tw = useTailwind();

  const buildAnalyticsProperties = useCallback(
    (action?: CardActions) =>
      withCardProvider(activeProviderId, {
        screen: analyticsScreen,
        entrypoint: analyticsEntryPoint,
        mode,
        card_type: cardType,
        flow: analyticsFlow,
        card_state: analyticsCardState,
        action,
      }),
    [
      activeProviderId,
      analyticsScreen,
      analyticsEntryPoint,
      mode,
      cardType,
      analyticsFlow,
      analyticsCardState,
    ],
  );

  const trackCardButtonClick = useCallback(
    (action: CardActions | undefined) => {
      if (!analyticsScreen || !analyticsEntryPoint) return;

      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties(buildAnalyticsProperties(action))
          .build(),
      );
    },
    [
      analyticsScreen,
      analyticsEntryPoint,
      trackEvent,
      createEventBuilder,
      buildAnalyticsProperties,
    ],
  );

  useEffect(() => {
    if (
      hasTrackedViewRef.current ||
      !analyticsReady ||
      !analyticsScreen ||
      !analyticsEntryPoint
    ) {
      return;
    }

    hasTrackedViewRef.current = true;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CARD_VIEWED)
        .addProperties(buildAnalyticsProperties())
        .build(),
    );
  }, [
    analyticsReady,
    analyticsScreen,
    analyticsEntryPoint,
    trackEvent,
    createEventBuilder,
    buildAnalyticsProperties,
  ]);

  const handleLinkPress = useCallback(() => {
    trackCardButtonClick(CardActions.MONEY_ACCOUNT_METAMASK_CARD_LINK_BUTTON);
    onLinkPress?.();
  }, [trackCardButtonClick, onLinkPress]);

  const handleGetNowPress = useCallback(() => {
    trackCardButtonClick(
      CardActions.MONEY_ACCOUNT_METAMASK_CARD_GET_NOW_BUTTON,
    );
    onGetNowPress();
  }, [trackCardButtonClick, onGetNowPress]);

  const handleManagePress = useCallback(() => {
    trackCardButtonClick(CardActions.MONEY_ACCOUNT_METAMASK_CARD_MANAGE_BUTTON);
    onManagePress?.();
  }, [trackCardButtonClick, onManagePress]);

  const handleSetupSectionPress = useCallback(() => {
    trackCardButtonClick(CardActions.MONEY_ACCOUNT_METAMASK_CARD_SETUP_BUTTON);
    onManagePress?.();
  }, [trackCardButtonClick, onManagePress]);

  const handleSetupContinuePress = useCallback(() => {
    trackCardButtonClick(CardActions.MONEY_ACCOUNT_METAMASK_CARD_SETUP_BUTTON);
    onSetupContinuePress?.();
  }, [trackCardButtonClick, onSetupContinuePress]);

  const handleSignInPress = useCallback(() => {
    trackCardButtonClick(CardActions.AUTHENTICATION_LOGIN_BUTTON);
    onSignInPress?.();
  }, [trackCardButtonClick, onSignInPress]);

  const isInteractionDisabled =
    mode === 'verifying' ||
    mode === 'loading' ||
    isLinkDisabled ||
    (mode === 'setup' && setupView?.kind === 'reconciling');

  const pressHandler = useMemo(
    () =>
      isInteractionDisabled
        ? undefined
        : (
            {
              upsell: handleGetNowPress,
              link: handleLinkPress,
              manage: handleManagePress,
              setup: handleSetupSectionPress,
              sign_in: handleSignInPress,
            } satisfies Partial<Record<MoneyMetaMaskCardMode, () => void>>
          )[mode],
    [
      handleGetNowPress,
      handleLinkPress,
      handleManagePress,
      handleSetupSectionPress,
      handleSignInPress,
      isInteractionDisabled,
      mode,
    ],
  );

  const handleContentPress = useCallback(() => {
    pressHandler?.();
  }, [pressHandler]);

  const handleHeaderPress = useCallback(() => {
    onHeaderPress?.(mode);
    pressHandler?.();
  }, [mode, onHeaderPress, pressHandler]);

  let content: React.ReactNode = null;
  if (mode === 'link') {
    content = (
      <LinkContent
        showMetalCard={showMetalCard}
        apy={apy}
        hideCardImage={hideCardImage}
      />
    );
  } else if (mode === 'manage') {
    content = (
      <ManageContent
        cardBalance={cardBalance ?? ''}
        isBalanceLoading={isBalanceLoading}
        isBalanceStale={isBalanceStale}
        showMetalCard={showMetalCard}
        privacyMode={privacyMode}
      />
    );
  } else if (mode === 'setup') {
    content = setupView ? (
      <SetupContent setupView={setupView} showMetalCard={showMetalCard} />
    ) : null;
  } else if (mode === 'sign_in') {
    content = <SignInContent />;
  } else if (mode === 'verifying') {
    content = (
      <Box twClassName="pt-3">
        <BannerAlert
          severity={BannerAlertSeverity.Warning}
          description={strings('money.metamask_card.verification_pending')}
          descriptionProps={{ fontWeight: FontWeight.Medium }}
          style={FLAT_BANNER_ALERT_STYLE}
          testID={MoneyMetaMaskCardTestIds.VERIFYING_BANNER}
        />
      </Box>
    );
  } else if (mode === 'loading') {
    content = (
      <Box
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        twClassName="py-3"
        testID={MoneyMetaMaskCardTestIds.LOADING_SPINNER}
      >
        <Spinner spinnerIconProps={{ size: IconSize.Lg }} />
      </Box>
    );
  } else {
    // Upsell mode
    content = (
      <>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          color={TextColor.TextAlternative}
        >
          {strings('money.metamask_card.subtitle')}
        </Text>
        <CardRow
          isMetalCard={false}
          cardName={strings('money.metamask_card.virtual_card')}
          testID={MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW}
        />
      </>
    );
  }

  const headerTitleKey = HEADER_TITLE_KEY_BY_MODE[mode];
  // Continue is its own control. Leaving it inside the row press target makes
  // VoiceOver treat the whole section as one button, so Continue never gets a
  // turn, and a tap can fire either action.
  const showsSetupContinue =
    mode === 'setup' &&
    (setupView?.kind === 'action_required' ||
      setupView?.kind === 'kyc_reverify');
  const setupContinueLabel = strings(
    setupView?.kind === 'action_required' && setupView.step === 'rejected'
      ? 'card.card_home.messages.setup_incomplete.rejected_confirm_button_label'
      : 'money.metamask_card.setup.continue',
  );
  const showsSignIn = mode === 'sign_in';

  const contentPressable = (
    <Pressable
      testID={MoneyMetaMaskCardTestIds.CONTENT}
      style={tw.style('gap-3')}
      onPress={pressHandler ? handleContentPress : undefined}
    >
      {content}
    </Pressable>
  );

  return (
    <Box
      twClassName="px-4 py-3 gap-3"
      testID={MoneyMetaMaskCardTestIds.CONTAINER}
    >
      <MoneySectionHeader
        testID={MoneyMetaMaskCardTestIds.HEADER}
        title={strings(headerTitleKey)}
        onPress={pressHandler ? handleHeaderPress : undefined}
      />
      {showsSetupContinue ? (
        <Box twClassName="gap-4">
          {contentPressable}
          <Button
            variant={ButtonVariant.Secondary}
            isFullWidth
            onPress={handleSetupContinuePress}
            isLoading={isSetupContinueLoading}
            isDisabled={isSetupContinueLoading}
            testID={MoneyMetaMaskCardTestIds.SETUP_CONTINUE_BUTTON}
          >
            {setupContinueLabel}
          </Button>
        </Box>
      ) : showsSignIn ? (
        <Box twClassName="gap-4">
          {contentPressable}
          <Button
            variant={ButtonVariant.Secondary}
            isFullWidth
            onPress={handleSignInPress}
            testID={MoneyMetaMaskCardTestIds.SIGN_IN_BUTTON}
          >
            {strings('money.metamask_card.sign_in_cta')}
          </Button>
        </Box>
      ) : (
        contentPressable
      )}
    </Box>
  );
};

export default MoneyMetaMaskCard;
