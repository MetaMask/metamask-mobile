import React from 'react';
import { Pressable } from 'react-native';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  MoneyUpsellKind,
  type MoneyUpsellModel,
} from './MoneyUpsellMessage.utils';

interface MoneyUpsellMessageProps {
  model: MoneyUpsellModel;
  privacyMode?: boolean;
  onPress: () => void;
  testID: string;
}

const MESSAGE_KEYS = {
  [MoneyUpsellKind.PayForItself]: {
    prefix: 'pro_hub.money_upsell.pay_for_itself_prefix',
    suffix: 'pro_hub.money_upsell.pay_for_itself_suffix',
  },
  [MoneyUpsellKind.EarnMore]: {
    prefix: 'pro_hub.money_upsell.earn_more_prefix',
    suffix: 'pro_hub.money_upsell.earn_more_suffix',
  },
} as const;

/**
 * Extra touch area above and below the one-line text. The text is 22 px tall,
 * so 11 px on each side makes the tap target 44 px, the minimum we aim for.
 */
const HIT_SLOP = { top: 11, bottom: 11, left: 0, right: 0 } as const;

/** Message under the Money row. A tap starts the add funds flow. */
const MoneyUpsellMessage = ({
  model,
  privacyMode = false,
  onPress,
  testID,
}: MoneyUpsellMessageProps) => {
  const keys =
    model.kind === MoneyUpsellKind.AddFunds
      ? undefined
      : MESSAGE_KEYS[model.kind];

  // The arrow sits inline, right after the last word. A no-break space keeps
  // it on the same line as that word.
  const arrow = (
    <Icon
      name={IconName.ArrowRight}
      size={IconSize.Sm}
      color={IconColor.IconDefault}
    />
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={HIT_SLOP}
      testID={testID}
    >
      <Text variant={TextVariant.BodySm} color={TextColor.TextDefault}>
        {keys ? (
          <>
            {`${strings(keys.prefix)} `}
            <SensitiveText
              variant={TextVariant.BodySm}
              color={TextColor.SuccessDefault}
              isHidden={privacyMode}
              length={SensitiveTextLength.Short}
              testID={`${testID}-amount`}
            >
              {model.amount}
            </SensitiveText>
            {` ${strings(keys.suffix)}\u00A0`}
          </>
        ) : (
          `${strings('pro_hub.money_upsell.add_funds')}\u00A0`
        )}
        {arrow}
      </Text>
    </Pressable>
  );
};

export default MoneyUpsellMessage;
