import React, { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { strings } from '../../../../../../locales/i18n';

type FaqQuestionKey = `faq_q${number}`;
type FaqAnswerKey = `faq_a${number}`;
type FaqAnswerTranslationKey = FaqAnswerKey | `${FaqAnswerKey}_${string}`;

/**
 * Configuration for one rendered part of a multi-part FAQ answer.
 */
type FaqAnswerPartConfig =
  | { partType: 'paragraph'; translationKey: FaqAnswerTranslationKey }
  | {
      partType: 'list';
      translationKeys: readonly FaqAnswerTranslationKey[];
    };

type FaqAnswerConfig =
  | {
      format: 'single-text';
      answerKey: FaqAnswerKey;
      noApyAnswerKey?: `${FaqAnswerKey}_no_apy`;
    }
  | {
      format: 'multi-part';
      parts: readonly FaqAnswerPartConfig[];
    };

type FaqLinkAction = 'card-fees';
type FaqLinkActions = Record<FaqLinkAction, () => void>;

interface FaqLinkConfig {
  translationKey: FaqAnswerTranslationKey;
  action: FaqLinkAction;
}

interface FaqLink {
  label: string;
  testID: string;
  onPress: () => void;
}

interface FaqItemConfig {
  questionKey: FaqQuestionKey;
  answer: FaqAnswerConfig;
  link?: FaqLinkConfig;
}

const FAQ_ITEMS: readonly FaqItemConfig[] = [
  {
    questionKey: 'faq_q1',
    answer: {
      format: 'single-text',
      answerKey: 'faq_a1',
      noApyAnswerKey: 'faq_a1_no_apy',
    },
  },
  {
    questionKey: 'faq_q2',
    answer: { format: 'single-text', answerKey: 'faq_a2' },
  },
  {
    questionKey: 'faq_q3',
    answer: { format: 'single-text', answerKey: 'faq_a3' },
  },
  {
    questionKey: 'faq_q11',
    answer: { format: 'single-text', answerKey: 'faq_a11' },
  },
  {
    questionKey: 'faq_q12',
    answer: { format: 'single-text', answerKey: 'faq_a12' },
  },
  {
    questionKey: 'faq_q4',
    answer: { format: 'single-text', answerKey: 'faq_a4' },
    link: { translationKey: 'faq_a4_link', action: 'card-fees' },
  },
  {
    questionKey: 'faq_q5',
    answer: {
      format: 'single-text',
      answerKey: 'faq_a5',
      noApyAnswerKey: 'faq_a5_no_apy',
    },
  },
  {
    questionKey: 'faq_q6',
    answer: {
      format: 'multi-part',
      parts: [
        {
          partType: 'paragraph',
          translationKey: 'faq_a6_intro',
        },
        {
          partType: 'list',
          translationKeys: ['faq_a6_yield_item', 'faq_a6_incentives_item'],
        },
        {
          partType: 'paragraph',
          translationKey: 'faq_a6_incentives_change_body',
        },
        {
          partType: 'paragraph',
          translationKey: 'faq_a6_providers_body',
        },
      ],
    },
  },
  {
    questionKey: 'faq_q7',
    answer: { format: 'single-text', answerKey: 'faq_a7' },
  },
  {
    questionKey: 'faq_q8',
    answer: { format: 'single-text', answerKey: 'faq_a8' },
  },
  {
    questionKey: 'faq_q9',
    answer: { format: 'single-text', answerKey: 'faq_a9' },
  },
  {
    questionKey: 'faq_q10',
    answer: { format: 'single-text', answerKey: 'faq_a10' },
  },
];

const ANIMATION_DURATION = 200;

const HOW_IT_WORKS_PAGE_KEY = 'money.how_it_works_page';

type FaqAnswerPart =
  | { partType: 'paragraph'; text: string }
  | { partType: 'list'; items: string[] };

type FaqItemAnswerProps =
  | { answer: string; answerParts?: never }
  | { answerParts: FaqAnswerPart[]; answer?: never };

const getFaqAnswerTranslation = (
  translationKey: FaqAnswerTranslationKey,
  params?: { percentage?: number; tokenBullets?: string },
) =>
  strings(`${HOW_IT_WORKS_PAGE_KEY}.${translationKey}`, {
    ...params,
  });

const getFaqAnswerParts = (
  parts: readonly FaqAnswerPartConfig[],
): FaqAnswerPart[] =>
  parts.map((part) =>
    part.partType === 'list'
      ? {
          partType: 'list',
          items: part.translationKeys.map((translationKey) =>
            getFaqAnswerTranslation(translationKey),
          ),
        }
      : {
          partType: 'paragraph',
          text: getFaqAnswerTranslation(part.translationKey),
        },
  );

const getFaqAnswerProps = (
  answerConfig: FaqAnswerConfig,
  apyPercent: number | undefined,
  tokenBullets: string,
): FaqItemAnswerProps => {
  if (answerConfig.format === 'multi-part') {
    return { answerParts: getFaqAnswerParts(answerConfig.parts) };
  }

  const answerKey =
    apyPercent === undefined && answerConfig.noApyAnswerKey
      ? answerConfig.noApyAnswerKey
      : answerConfig.answerKey;

  return {
    answer: getFaqAnswerTranslation(answerKey, {
      percentage: apyPercent,
      tokenBullets,
    }),
  };
};

const FaqDivider = () => <Box className="h-px bg-border-muted" />;

const FaqAnswerParts = ({
  parts,
  link,
}: {
  parts: FaqAnswerPart[];
  link?: FaqLink;
}): React.JSX.Element => (
  <Box className="gap-3">
    {parts.map((part, index) => {
      if (part.partType === 'list') {
        return (
          <Box key={`list-${index}`} className="gap-1">
            {part.items.map((item) => (
              <Text
                key={item}
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {`• ${item}`}
              </Text>
            ))}
          </Box>
        );
      }
      return (
        <Text
          key={`paragraph-${index}`}
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
        >
          {part.text}
        </Text>
      );
    })}
    {link && (
      <TextButton onPress={link.onPress} testID={link.testID}>
        {link.label}
      </TextButton>
    )}
  </Box>
);

const FaqItem = ({
  question,
  answer,
  answerParts,
  isLast,
  link,
  testID,
}: {
  question: string;
  isLast: boolean;
  link?: FaqLink;
  testID: string;
} & FaqItemAnswerProps) => {
  const [expanded, setExpanded] = useState(false);
  const rotation = useSharedValue(0);

  const animatedArrowStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const handlePress = useCallback(() => {
    setExpanded((prev) => {
      rotation.value = withTiming(prev ? 0 : 180, {
        duration: ANIMATION_DURATION,
        easing: Easing.out(Easing.ease),
      });
      return !prev;
    });
  }, [rotation]);

  return (
    <Pressable onPress={handlePress} testID={testID}>
      <Box className={isLast ? 'px-4 pt-5' : 'px-4 py-5'}>
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
          className="gap-2"
        >
          <Box className="flex-1">
            <Text variant={TextVariant.HeadingSm} fontWeight={FontWeight.Bold}>
              {question}
            </Text>
          </Box>
          <Animated.View style={animatedArrowStyle}>
            <Icon
              name={IconName.ArrowDown}
              size={IconSize.Md}
              color={IconColor.IconDefault}
            />
          </Animated.View>
        </Box>
        {expanded && (
          <Box className="mt-3">
            {answerParts ? (
              <FaqAnswerParts parts={answerParts} link={link} />
            ) : (
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {answer}
                {link && (
                  <TextButton onPress={link.onPress} testID={link.testID}>
                    {link.label}
                  </TextButton>
                )}
              </Text>
            )}
          </Box>
        )}
      </Box>
    </Pressable>
  );
};

interface MoneyFaqListProps {
  apyPercent?: number;
  tokenBullets: string;
  linkActions: FaqLinkActions;
  itemTestId: (itemNumber: number) => string;
  linkTestId: string;
}

export const MoneyFaqList = ({
  apyPercent,
  tokenBullets,
  linkActions,
  itemTestId,
  linkTestId,
}: MoneyFaqListProps) => (
  <>
    {FAQ_ITEMS.map((item, index) => {
      const itemNumber = index + 1;
      const answerProps = getFaqAnswerProps(
        item.answer,
        apyPercent,
        tokenBullets,
      );
      return (
        <React.Fragment key={item.questionKey}>
          {index > 0 && <FaqDivider />}
          <FaqItem
            question={strings(`money.how_it_works_page.${item.questionKey}`, {
              percentage: apyPercent,
            })}
            {...answerProps}
            isLast={index === FAQ_ITEMS.length - 1}
            link={
              item.link
                ? {
                    label: getFaqAnswerTranslation(item.link.translationKey),
                    testID: linkTestId,
                    onPress: linkActions[item.link.action],
                  }
                : undefined
            }
            testID={itemTestId(itemNumber)}
          />
        </React.Fragment>
      );
    })}
  </>
);
