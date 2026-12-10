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

/**
 * One rendered block of a multi-part FAQ answer. Plain answers stay strings;
 * answers that need structure (intro, list) render as sections.
 */
type FaqAnswerSection =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

interface FaqItemConfig {
  questionKey: FaqQuestionKey;
  answerKey?: FaqAnswerKey;
  noApyAnswerKey?: `${FaqAnswerKey}_no_apy`;
  hasCardFeesLink?: boolean;
  hasYieldBreakdownAnswer?: boolean;
}

const FAQ_ITEMS: readonly FaqItemConfig[] = [
  {
    questionKey: 'faq_q1',
    answerKey: 'faq_a1',
    noApyAnswerKey: 'faq_a1_no_apy',
  },
  { questionKey: 'faq_q2', answerKey: 'faq_a2' },
  { questionKey: 'faq_q3', answerKey: 'faq_a3' },
  { questionKey: 'faq_q11', answerKey: 'faq_a11' },
  { questionKey: 'faq_q12', answerKey: 'faq_a12' },
  {
    questionKey: 'faq_q4',
    answerKey: 'faq_a4',
    hasCardFeesLink: true,
  },
  {
    questionKey: 'faq_q5',
    answerKey: 'faq_a5',
    noApyAnswerKey: 'faq_a5_no_apy',
  },
  { questionKey: 'faq_q6', hasYieldBreakdownAnswer: true },
  { questionKey: 'faq_q7', answerKey: 'faq_a7' },
  { questionKey: 'faq_q8', answerKey: 'faq_a8' },
  { questionKey: 'faq_q9', answerKey: 'faq_a9' },
  { questionKey: 'faq_q10', answerKey: 'faq_a10' },
];

const ANIMATION_DURATION = 200;

const HOW_IT_WORKS_PAGE_KEY = 'money.how_it_works_page';

/** Sectioned answer for "Where does the yield come from?" (faq_q6). */
const getYieldBreakdownAnswerSections = (): FaqAnswerSection[] => [
  {
    kind: 'paragraph',
    text: strings(`${HOW_IT_WORKS_PAGE_KEY}.faq_a6_intro`),
  },
  {
    kind: 'list',
    items: [
      strings(`${HOW_IT_WORKS_PAGE_KEY}.faq_a6_yield_item`),
      strings(`${HOW_IT_WORKS_PAGE_KEY}.faq_a6_incentives_item`),
    ],
  },
  {
    kind: 'paragraph',
    text: strings(`${HOW_IT_WORKS_PAGE_KEY}.faq_a6_incentives_change_body`),
  },
  {
    kind: 'paragraph',
    text: strings(`${HOW_IT_WORKS_PAGE_KEY}.faq_a6_providers_body`),
  },
];

const FaqDivider = () => <Box className="h-px bg-border-muted" />;

const FaqAnswerSections = ({
  sections,
}: {
  sections: FaqAnswerSection[];
}): React.JSX.Element => (
  <Box className="gap-3">
    {sections.map((section, index) => {
      if (section.kind === 'list') {
        return (
          <Box key={`list-${index}`} className="gap-1">
            {section.items.map((item) => (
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
          {section.text}
        </Text>
      );
    })}
  </Box>
);

const FaqItem = ({
  question,
  answer,
  answerSections,
  link,
  testID,
}: {
  question: string;
  answer?: string;
  answerSections?: FaqAnswerSection[];
  link?: { label: string; testID: string; onPress: () => void };
  testID: string;
}) => {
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
      <Box className="px-4 py-5">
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
            {answerSections ? (
              <FaqAnswerSections sections={answerSections} />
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
  onCardFeesPress: () => void;
  itemTestId: (itemNumber: number) => string;
  linkTestId: string;
}

export const MoneyFaqList = ({
  apyPercent,
  tokenBullets,
  onCardFeesPress,
  itemTestId,
  linkTestId,
}: MoneyFaqListProps) => (
  <>
    {FAQ_ITEMS.map((item, index) => {
      const itemNumber = index + 1;
      const answerKey =
        apyPercent === undefined && item.noApyAnswerKey
          ? item.noApyAnswerKey
          : item.answerKey;
      const answerSections = item.hasYieldBreakdownAnswer
        ? getYieldBreakdownAnswerSections()
        : undefined;
      return (
        <React.Fragment key={item.questionKey}>
          {index > 0 && <FaqDivider />}
          <FaqItem
            question={strings(`money.how_it_works_page.${item.questionKey}`, {
              percentage: apyPercent,
            })}
            answer={
              answerSections
                ? undefined
                : strings(`money.how_it_works_page.${answerKey}`, {
                    percentage: apyPercent,
                    tokenBullets,
                  })
            }
            answerSections={answerSections}
            link={
              item.hasCardFeesLink
                ? {
                    label: strings('money.how_it_works_page.faq_a4_link'),
                    testID: linkTestId,
                    onPress: onCardFeesPress,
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
