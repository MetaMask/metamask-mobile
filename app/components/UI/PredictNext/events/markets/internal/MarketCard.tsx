import React from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { formatPercent } from '../../shared/formatting';
import { UnderlinedTextButton } from '../../shared/ui';

interface ChildrenProps {
  children: React.ReactNode;
}

interface RootProps extends ChildrenProps {
  testID?: string;
}

const Root = ({ children, testID }: RootProps) => (
  <Box
    testID={testID}
    className="gap-[14px] overflow-hidden rounded-2xl bg-section p-4"
  >
    {children}
  </Box>
);

const Footer = ({ children }: ChildrenProps) => (
  <Box className="-mx-4 -mb-4">{children}</Box>
);

const Header = ({ children }: ChildrenProps) => (
  <Box className="flex-row items-center gap-3">{children}</Box>
);

const Summary = ({ children }: ChildrenProps) => (
  <Box className="min-w-0 flex-1 gap-1">{children}</Box>
);

interface TitleProps {
  children: string;
  testID?: string;
  /** Makes the title a button that opens the Market's rules. */
  onPress?: () => void;
  accessibilityHint?: string;
}

// Reaches 44 px around short titles such as "Tie". The bottom slop overlaps
// the inert volume line below on purpose.
const TITLE_HIT_SLOP = { top: 10, bottom: 10, left: 12, right: 12 };

const Title = ({
  children,
  testID,
  onPress,
  accessibilityHint,
}: TitleProps): React.JSX.Element =>
  onPress ? (
    <UnderlinedTextButton
      testID={testID}
      variant={TextVariant.HeadingSm}
      fontWeight={FontWeight.Bold}
      hitSlop={TITLE_HIT_SLOP}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
    >
      {children}
    </UnderlinedTextButton>
  ) : (
    <Text
      testID={testID}
      variant={TextVariant.HeadingSm}
      fontWeight={FontWeight.Bold}
      numberOfLines={1}
    >
      {children}
    </Text>
  );

const Volume = ({ value, testID }: { value: string; testID?: string }) => (
  <Text
    testID={testID}
    variant={TextVariant.BodySm}
    color={TextColor.TextAlternative}
    className="text-[13px] leading-[18px]"
  >
    {strings('predict.market.volume', { value: `$${value}` })}
  </Text>
);

const Percentage = ({ value, testID }: { value: number; testID?: string }) => (
  <Text
    testID={testID}
    variant={TextVariant.HeadingLg}
    fontWeight={FontWeight.Medium}
    className="leading-[30px]"
  >
    {formatPercent(value)}
  </Text>
);

const SplitBar = ({
  yesPercent,
  testID,
  yesTestID,
  noTestID,
}: {
  yesPercent: number;
  testID?: string;
  yesTestID?: string;
  noTestID?: string;
}) => (
  <Box testID={testID} className="h-0.5 flex-row gap-1">
    <Box
      testID={yesTestID}
      className="rounded-full bg-success-default"
      style={{ flex: yesPercent }}
    />
    <Box
      testID={noTestID}
      className="rounded-full bg-error-default"
      style={{ flex: 100 - yesPercent }}
    />
  </Box>
);

const Actions = ({ children }: ChildrenProps) => (
  <Box className="flex-row gap-2">{children}</Box>
);

const OutcomeButton = ({
  label,
  price,
  side,
  testID,
  onPress,
  isDisabled = false,
}: {
  label: string;
  price?: string;
  side: 'yes' | 'no';
  testID?: string;
  onPress?: () => void;
  isDisabled?: boolean;
}) => {
  const displayLabel = price ? `${label} · ${price}` : label;

  return (
    <Button
      testID={testID}
      accessibilityLabel={
        price ? `${label}, ${price}` : `${label}, price unavailable`
      }
      accessibilityState={{ disabled: isDisabled }}
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Lg}
      onPress={isDisabled ? undefined : onPress}
      isDisabled={isDisabled}
      className="h-12 min-w-0 flex-1 rounded-xl bg-muted px-2"
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Bold}
        color={
          side === 'yes' ? TextColor.SuccessDefault : TextColor.ErrorDefault
        }
        numberOfLines={1}
      >
        {displayLabel}
      </Text>
    </Button>
  );
};

export const MarketCard = {
  Root,
  Footer,
  Header,
  Summary,
  Title,
  Volume,
  Percentage,
  SplitBar,
  Actions,
  OutcomeButton,
};
