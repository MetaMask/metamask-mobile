import React, { useEffect, useReducer } from 'react';
import Animated, {
  FadeInDown,
  FadeOutUp,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { renderShortAddress } from '../../../../util/address';
import { useCollectiblesPacks } from '../hooks/collectibles-api/useCollectiblesPacks';
import { openingsFrom, recentOpeningsRequest } from '../utils/packOpenings';
import { View } from '../../primitives/View';

const rotationMs = 4500;

interface Props {
  packType: string;
}

export function PackActivityLine({ packType }: Props) {
  const tw = useTailwind();

  const isReducedMotion = useReducedMotion();

  const { data: openings } = useCollectiblesPacks(
    recentOpeningsRequest(packType),
  );

  const [step, nextStep] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    const timer = isReducedMotion
      ? undefined
      : setInterval(nextStep, rotationMs);
    return () => clearInterval(timer);
  }, [isReducedMotion]);

  const messages = openingsFrom(openings).flatMap(({ card, recipient }) =>
    card.rarity && recipient
      ? [
          strings(`collectibles.pack_detail.pulled_${card.rarity}`, {
            name: renderShortAddress(recipient.address),
          }),
        ]
      : [],
  );
  const message = messages[step % messages.length];

  return message ? (
    <View className="h-6 w-full overflow-hidden">
      <Animated.View
        key={message}
        entering={FadeInDown}
        exiting={FadeOutUp}
        style={tw.style('absolute inset-0 items-center justify-center')}
      >
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          {message}
        </Text>
      </Animated.View>
    </View>
  ) : null;
}
