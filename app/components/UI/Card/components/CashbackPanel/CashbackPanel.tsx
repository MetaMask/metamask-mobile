import React, { useEffect, useState } from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  AvatarToken,
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSemantic,
  ButtonSemanticSeverity,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { MUSD_TOKEN } from '../../../Earn/constants/musd';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { strings } from '../../../../../../locales/i18n';
import ShimmerOverlay from '../../Views/SpendingLimit/components/ShimmerOverlay';
import { CashbackPanelSelectors } from './CashbackPanel.testIds';

export type CashbackPanelStatus =
  | 'loading'
  | 'accruing'
  | 'claimable'
  | 'claiming'
  /** Balance is at or below the payout fee: greyed pill, "keep spending". */
  | 'belowMinimum'
  /**
   * Backend says not withdrawable, or the destination can't be resolved.
   * Looks claimable; tapping explains why it can't be claimed right now.
   */
  | 'unclaimable'
  /**
   * Nothing is claimable yet, but pending, held or blocked mUSD exists.
   * The pill shows that amount; tapping explains why it can't be claimed.
   */
  | 'notYetClaimable'
  | 'setupMoneyAccount'
  | 'setupFunding'
  | 'unavailable';

export interface CashbackPanelProps {
  status: CashbackPanelStatus;
  /** Everything accrued, formatted (e.g. "$12.30"). A claim pays all of it. */
  amountLabel: string;
  /** Whether anything has accrued (false right after a claim or before any spend). */
  hasBalance: boolean;
  /**
   * Lifetime cashback earned from card spend, formatted. Shown in the empty
   * state (nothing accrued yet, e.g. right after a claim) when above zero.
   */
  lifetimeEarnedLabel?: string;
  /** Card cashback rate in percent (e.g. "1"), shown in the title. */
  percentageLabel?: string;
  onClaim: () => void;
  onSetup: () => void;
}

const getLifetimeLabel = (amount: string) =>
  strings('card.card_home.cashback_panel.lifetime', { amount });

// The pill shows the amount, so the sublabel never repeats it.
export const getCashbackSublabel = ({
  status,
  lifetimeEarnedLabel,
}: CashbackPanelProps): string => {
  switch (status) {
    case 'claimable':
    case 'unclaimable':
      // Destination is only shown in the payout toast, never in the panel.
      return strings('card.card_home.cashback_panel.ready');
    case 'notYetClaimable':
      return strings('card.card_home.cashback_panel.not_yet_claimable');
    case 'belowMinimum':
      return strings('card.card_home.cashback_panel.keep_spending');
    case 'claiming':
      return strings('card.card_home.cashback_panel.claiming');
    case 'setupMoneyAccount':
      return strings('card.card_home.cashback_panel.setup_money_account');
    case 'setupFunding':
      return strings('card.card_home.cashback_panel.setup_funding');
    case 'unavailable':
      return strings('card.card_home.cashback_panel.unavailable');
    case 'accruing':
    default:
      return lifetimeEarnedLabel
        ? getLifetimeLabel(lifetimeEarnedLabel)
        : strings('card.card_home.cashback_panel.zero');
  }
};

/** "1% cashback" when the rate is known, otherwise "Cashback". */
export const getCashbackTitle = (percentageLabel?: string): string =>
  percentageLabel
    ? strings('card.card_home.cashback_panel.title_rate', {
        percentage: percentageLabel,
      })
    : strings('card.card_home.cashback_panel.title');

/** Hold time for each line of the empty-state crossfade. */
export const CASHBACK_CROSSFADE_HOLD_MS = 5000;
/** Fade out / fade in time for the empty-state crossfade. */
export const CASHBACK_CROSSFADE_FADE_MS = 400;

/**
 * Empty state for a returning user: alternates the lifetime total with the
 * spend prompt, fading between them. Reduce Motion keeps the lifetime line.
 */
const CrossfadeSublabel = ({ lines }: { lines: [string, string] }) => {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      setIndex(0);
      opacity.value = 1;
      return undefined;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const cycle = () => {
      timers.push(
        setTimeout(() => {
          opacity.value = withTiming(0, {
            duration: CASHBACK_CROSSFADE_FADE_MS,
          });
          timers.push(
            setTimeout(() => {
              setIndex((current) => (current + 1) % 2);
              opacity.value = withTiming(1, {
                duration: CASHBACK_CROSSFADE_FADE_MS,
              });
              cycle();
            }, CASHBACK_CROSSFADE_FADE_MS),
          );
        }, CASHBACK_CROSSFADE_HOLD_MS),
      );
    };
    cycle();
    return () => timers.forEach(clearTimeout);
  }, [opacity, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View style={style}>
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        accessibilityLabel={lines.join('. ')}
        testID={CashbackPanelSelectors.SUBLABEL}
      >
        {lines[index]}
      </Text>
    </Animated.View>
  );
};

// Clips the claim pill's shimmer to ButtonBase's rounded-full.
// Softer than ShimmerOverlay's default (0.25) peak: the pill is small and
// green, so the default read as too intense (design call, 26 Nov 2026).
const PILL_SHIMMER_COLORS = [
  'rgba(255,255,255,0)',
  'rgba(255,255,255,0.08)',
  'rgba(255,255,255,0)',
] as const;

const PILL_RADIUS = 999;

/** Claim / set up / amount pill. */
export const CashbackPill = ({
  isShimmering = false,
  ...props
}: CashbackPanelProps & {
  /** Sweep over the claim pill while a payout is ready to claim. */
  isShimmering?: boolean;
}) => {
  const { status, amountLabel, onClaim, onSetup } = props;

  if (
    status === 'claimable' ||
    status === 'unclaimable' ||
    status === 'notYetClaimable' ||
    status === 'claiming'
  ) {
    const isClaiming = status === 'claiming';
    const claimButton = (
      <ButtonSemantic
        severity={ButtonSemanticSeverity.Success}
        size={ButtonSize.Sm}
        className="rounded-full"
        onPress={onClaim}
        isLoading={isClaiming}
        isDisabled={isClaiming}
        accessibilityLabel={strings(
          'card.card_home.cashback_panel.claim_a11y',
          {
            amount: amountLabel,
          },
        )}
        testID={CashbackPanelSelectors.PILL}
      >
        {amountLabel}
      </ButtonSemantic>
    );
    return isShimmering && !isClaiming ? (
      <Box testID={CashbackPanelSelectors.PILL_SHIMMER}>
        <ShimmerOverlay
          borderRadius={PILL_RADIUS}
          colors={PILL_SHIMMER_COLORS}
          sweepDurationMs={2000}
          pauseDurationMs={2500}
        >
          {claimButton}
        </ShimmerOverlay>
      </Box>
    ) : (
      claimButton
    );
  }

  if (status === 'setupMoneyAccount' || status === 'setupFunding') {
    return (
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        className="rounded-full"
        onPress={onSetup}
        testID={CashbackPanelSelectors.PILL}
      >
        {strings('card.card_home.cashback_panel.set_up')}
      </Button>
    );
  }

  return (
    <Button
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Sm}
      className="rounded-full"
      isDisabled
      onPress={() => undefined}
      testID={CashbackPanelSelectors.PILL}
    >
      {amountLabel}
    </Button>
  );
};

/**
 * Card home cashback panel: accrued mUSD back and a one-tap claim pill that
 * pays out the full balance.
 */
const CashbackPanel = (props: CashbackPanelProps) => {
  const { status, hasBalance } = props;

  const isLoading = status === 'loading';
  // Nothing accrued and nothing to claim, but cashback earned before.
  const isReturningEmpty =
    status === 'accruing' && !hasBalance && !!props.lifetimeEarnedLabel;
  // The claim pill shimmers while claimable, unless Reduce Motion is on.
  const reduceMotion = useReducedMotion();
  const isPillShimmering =
    (status === 'claimable' || status === 'unclaimable') && !reduceMotion;

  return (
    <Box
      className="mx-4 rounded-xl bg-background-muted p-4"
      testID={CashbackPanelSelectors.CONTAINER}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={3}
      >
        <AvatarToken
          name={MUSD_TOKEN.symbol}
          src={MUSD_TOKEN.imageSource as { uri?: string } | number}
          size={AvatarTokenSize.Md}
          testID={CashbackPanelSelectors.ICON}
        />
        <Box className="flex-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
            testID={CashbackPanelSelectors.TITLE}
          >
            {getCashbackTitle(props.percentageLabel)}
          </Text>
          {isLoading ? (
            <Skeleton
              className="mt-1 h-4 w-32 rounded-md"
              testID={CashbackPanelSelectors.SKELETON}
            />
          ) : isReturningEmpty ? (
            <CrossfadeSublabel
              lines={[
                getLifetimeLabel(props.lifetimeEarnedLabel as string),
                strings('card.card_home.cashback_panel.zero'),
              ]}
            />
          ) : (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              testID={CashbackPanelSelectors.SUBLABEL}
            >
              {getCashbackSublabel(props)}
            </Text>
          )}
        </Box>
        {isLoading ? (
          <Skeleton className="h-8 w-20 rounded-full" />
        ) : (
          // MMDS buttons default to self-start, which would pin the pill to the
          // top of this row; the wrapper is centred by the row instead.
          <Box>
            <CashbackPill {...props} isShimmering={isPillShimmering} />
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default CashbackPanel;
