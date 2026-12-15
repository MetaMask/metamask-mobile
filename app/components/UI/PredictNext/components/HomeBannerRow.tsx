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
 * The green verified tick, scaled as one from its 140×107 artboard into the
 * 72pt slot so neither the static checkmark nor the Rive view is cropped, and
 * withheld until Reduce Motion resolves so it never flashes static.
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
 * The banner's layout: art beside a title, a description and an optional
 * action. The row is one press target; the close button sits beside it rather
 * than inside it, because on Android a press on a nested pressable can also
 * press the row.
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
  // One label for the whole row, so the instruction is read, not skipped. The
  // parts already end in periods, so strip them before joining on '. '.
  const accessibilityLabel = [title, description, actionLabel]
    .filter((part): part is string => Boolean(part))
    .map((part) => part.replace(/\.+$/, ''))
    .join('. ');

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
          // The row is the one press target: the button only shows the action
          // and passes touches through, and stays out of the accessibility
          // tree so the row is not announced as two buttons.
          <Box
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="mt-2 self-start"
            pointerEvents="none"
          >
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
          accessibilityLabel={accessibilityLabel}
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
