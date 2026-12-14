import React, { type ReactNode } from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import VerifiedCheckAnimation from '../../KYC/components/VerifiedCheckAnimation';
import { useReduceMotionState } from '../../Money/hooks/useReduceMotion';

const ART_SIZE = 72;
const VERIFIED_CHECK_WIDTH = 140;
const VERIFIED_CHECK_HEIGHT = 107;
const noop = () => undefined;

/**
 * The green verified tick, from `VerifiedCheckAnimation`. The tick and its
 * Rive view are drawn at 140×107 and scaled as one into the 72pt slot, so the
 * static checkmark and the Rive artboard keep their proportions and neither is
 * cropped. Withheld until Reduce Motion resolves, so it never flashes static.
 */
export const VerifiedArt = () => {
  const reduceMotion = useReduceMotionState();
  const mode =
    reduceMotion === null ? 'pending' : reduceMotion ? 'static' : 'animate';

  return (
    <Box
      style={{
        width: VERIFIED_CHECK_WIDTH,
        height: VERIFIED_CHECK_HEIGHT,
        transform: [{ scale: ART_SIZE / VERIFIED_CHECK_WIDTH }],
      }}
    >
      <VerifiedCheckAnimation mode={mode} onEntranceStart={noop} />
    </Box>
  );
};

interface HomeBannerRowProps {
  testID: string;
  /** Decorative art for the 72pt slot. The slot is left out when it is missing. */
  art?: ReactNode;
  title: string;
  description: string;
  /** Small secondary button under the description. */
  actionLabel?: string;
  /** Called when the whole row is pressed. Without it the row is static. */
  onPress?: () => void;
  /** Hides the banner. Without it there is no close button. */
  onDismiss?: () => void;
  /** Test id for the close button, owned by the banner that can be closed. */
  dismissTestID?: string;
}

/**
 * The banner's layout: a 72x72 art slot beside a title, a description and an
 * optional secondary button. The whole row is one press target when `onPress`
 * is given. The close button is laid over the row's top-right corner as a
 * sibling rather than nested inside it, because on Android a press on a nested
 * pressable can also press the row.
 */
export const HomeBannerRow = ({
  art,
  title,
  description,
  actionLabel,
  onPress,
  onDismiss,
  dismissTestID,
  testID,
}: HomeBannerRowProps) => {
  const tw = useTailwind();
  const rowClasses =
    'flex-row items-start gap-4 rounded-xl bg-section px-4 py-3';

  const content = (
    <>
      {art === undefined || art === null ? null : (
        // The art is decorative, so it stays out of the accessibility tree.
        <Box
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          className="size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg"
        >
          {art}
        </Box>
      )}
      <Box className="flex-1 gap-0.5">
        {/* pr-8 keeps the title clear of the close button over its row. */}
        <Text
          fontWeight={FontWeight.Medium}
          className={onDismiss ? 'pr-8' : undefined}
          variant={TextVariant.BodyMd}
        >
          {title}
        </Text>
        <Text color={TextColor.TextAlternative} variant={TextVariant.BodySm}>
          {description}
        </Text>
        {actionLabel ? (
          // The row is the one press target, so the button only shows the
          // action and passes touches through to it.
          <Box className="mt-2 self-start" pointerEvents="none">
            <Button variant={ButtonVariant.Secondary} size={ButtonSize.Sm}>
              {actionLabel}
            </Button>
          </Box>
        ) : null}
      </Box>
    </>
  );

  return (
    <Box>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel ? `${title}, ${actionLabel}` : title}
          onPress={onPress}
          style={({ pressed }) => tw.style(rowClasses, pressed && 'opacity-80')}
          testID={testID}
        >
          {content}
        </Pressable>
      ) : (
        <Box className={rowClasses} testID={testID}>
          {content}
        </Box>
      )}
      {onDismiss ? (
        <ButtonIcon
          accessibilityLabel={strings('navigation.close')}
          iconName={IconName.Close}
          onPress={onDismiss}
          size={ButtonIconSize.Sm}
          testID={dismissTestID}
          className="absolute right-4 top-3"
        />
      ) : null}
    </Box>
  );
};
