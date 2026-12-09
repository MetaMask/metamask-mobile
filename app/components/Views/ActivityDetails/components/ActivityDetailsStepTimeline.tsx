import React from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import {
  Box,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Routes from '../../../../constants/navigation/Routes';
import {
  StepConnector,
  StepDot,
  type StepDotStatus,
} from '../../../UI/StepTimeline';
import {
  useActivityBlockExplorer,
  type ActivityExplorerLink,
} from '../hooks/useActivityBlockExplorer';
import { ActivityDetailSection } from './ActivityDetailsLayout';
import {
  getActivityDetailsStepIconTestId,
  getActivityDetailsStepTestId,
} from '../ActivityDetails.testIds';

export type ActivityDetailsStepStatus =
  | 'completed'
  | 'pending'
  | 'failed'
  | 'upcoming';

export interface ActivityDetailsStep {
  label: string;
  subtext?: string;
  status: ActivityDetailsStepStatus;
  /** DESIGN PROTOTYPE: per-step external link (overrides the explorer link). */
  link?: ActivityExplorerLink;
}

export interface ActivityDetailsStepExplorerTarget {
  chainId: string;
  hash: string;
}

const WITHDRAW_CONNECTOR_DOT_COUNT = 7;

/**
 * DESIGN PROTOTYPE: connector that fills the whole row, so the dashes run
 * from the bottom edge of this step's dot to the top edge of the next one
 * (-my-2 reaches the dots' edges) with even gaps, centered on the dot.
 */
function WithdrawStepConnector() {
  return (
    <Box className="-my-2 flex-1 items-center justify-evenly">
      {Array.from({ length: WITHDRAW_CONNECTOR_DOT_COUNT }).map((_, index) => (
        <Box key={index} className="size-1 rounded-full bg-border-muted" />
      ))}
    </Box>
  );
}

const DOT_STATUS: Record<ActivityDetailsStepStatus, StepDotStatus> = {
  completed: 'success',
  failed: 'error',
  pending: 'warning',
  upcoming: 'muted',
};

function getStepTextColor(
  status: ActivityDetailsStepStatus,
  isWithdrawStyle = false,
): TextColor {
  // DESIGN PROTOTYPE (VBA withdraw): failed title stays default, the red
  // "Failed" line carries the error; a step not reached yet is grey like its dot.
  if (isWithdrawStyle) {
    return status === 'upcoming'
      ? TextColor.TextAlternative
      : TextColor.TextDefault;
  }
  return status === 'failed' ? TextColor.ErrorDefault : TextColor.TextDefault;
}

function getStepSubtextColor(status: ActivityDetailsStepStatus): TextColor {
  switch (status) {
    case 'failed':
      return TextColor.ErrorDefault;
    case 'pending':
      return TextColor.WarningDefault;
    case 'completed':
    case 'upcoming':
    default:
      return TextColor.TextAlternative;
  }
}

function useOpenExplorer() {
  const navigation = useNavigation<AppNavigationProp>();

  return React.useCallback(
    (link: ActivityExplorerLink | undefined) => {
      if (!link) {
        return;
      }

      navigation.navigate(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: { url: link.url, title: link.title },
      });
    },
    [navigation],
  );
}

export function ActivityDetailsStepTimeline({
  explorerTarget,
  steps,
  title,
  isWithdrawStyle = false,
}: {
  explorerTarget?: ActivityDetailsStepExplorerTarget;
  steps: ActivityDetailsStep[];
  title: string;
  /** DESIGN PROTOTYPE: VBA withdraw step label colors. */
  isWithdrawStyle?: boolean;
}) {
  const explorerLink = useActivityBlockExplorer(
    explorerTarget?.chainId,
    explorerTarget?.hash,
  );
  const openExplorer = useOpenExplorer();

  return (
    <ActivityDetailSection>
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
      >
        {title}
      </Text>
      <Box className="gap-0">
        {steps.map((step, index) => {
          const isLast = index === steps.length - 1;
          const stepLink = step.link ?? explorerLink;

          return (
            <Pressable
              key={`${step.label}-${index}`}
              disabled={!stepLink}
              onPress={() => openExplorer(stepLink)}
              testID={getActivityDetailsStepTestId(index)}
            >
              <Box className="flex-row items-start gap-3">
                <Box
                  className={
                    isWithdrawStyle
                      ? 'items-center self-stretch'
                      : 'items-center'
                  }
                >
                  <Box className="h-6 items-center justify-center">
                    <StepDot
                      status={
                        isWithdrawStyle && step.status === 'upcoming'
                          ? 'alternative'
                          : DOT_STATUS[step.status]
                      }
                    />
                  </Box>
                  {!isLast && isWithdrawStyle ? (
                    <WithdrawStepConnector />
                  ) : null}
                  {!isLast && !isWithdrawStyle ? <StepConnector /> : null}
                </Box>
                <Box className="flex-1 pb-2">
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={getStepTextColor(step.status, isWithdrawStyle)}
                  >
                    {step.label}
                  </Text>
                  {step.subtext ? (
                    <Text
                      variant={TextVariant.BodyMd}
                      color={getStepSubtextColor(step.status)}
                    >
                      {step.subtext}
                    </Text>
                  ) : null}
                </Box>
                {stepLink ? (
                  <Icon
                    name={IconName.ArrowSquareOut}
                    size={IconSize.Sm}
                    color={IconColor.IconAlternative}
                    testID={getActivityDetailsStepIconTestId(index)}
                  />
                ) : null}
              </Box>
            </Pressable>
          );
        })}
      </Box>
    </ActivityDetailSection>
  );
}
