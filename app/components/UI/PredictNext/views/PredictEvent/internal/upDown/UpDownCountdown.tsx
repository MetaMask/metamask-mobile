import React from 'react';
import type { TextStyle } from 'react-native';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import {
  formatSpokenTimeLeft,
  formatWindowTimer,
  getWindowTimeRemainingMs,
  useSharedNowMs,
} from '../../../../events/window';
import { UP_DOWN_FINAL_SECONDS_MS } from './upDownModel';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

const TABULAR_NUMS: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * The live window's countdown as the Polymarket Up/Down page's live time
 * slot shows it: a dot, "Live" and the `MM:SS` time left. In the last 60
 * seconds the dot and the timer turn red, as on the Up/Down card. Nothing
 * after the close. A screen reader says the pill as one status line, with
 * the same labels and spoken time as the Up/Down card. The only part of the
 * page that reads the shared
 * one-second clock, so the rest of the page does not re-render each second.
 */
export const UpDownCountdown = ({ endsAt }: { endsAt: string }) => {
  const nowMs = useSharedNowMs();
  const remainingMs = getWindowTimeRemainingMs({ endsAt }, nowMs);
  if (remainingMs === undefined || remainingMs === 0) {
    return null;
  }
  const isFinal = remainingMs <= UP_DOWN_FINAL_SECONDS_MS;
  const timer = formatWindowTimer(remainingMs);

  return (
    <Box
      twClassName={`flex-row items-center gap-2 self-start rounded-full border px-3 py-2 ${
        isFinal
          ? 'border-error-default bg-error-muted'
          : 'border-success-default bg-success-muted'
      }`}
      accessible
      accessibilityLabel={strings(
        isFinal
          ? 'predict_next.up_down.status_closing_accessibility_label'
          : 'predict_next.up_down.status_live_accessibility_label',
        { time: formatSpokenTimeLeft(remainingMs) },
      )}
      testID={UpDownEventBodyTestIds.COUNTDOWN}
    >
      <Box
        twClassName={`h-2 w-2 rounded-full ${
          isFinal ? 'bg-error-default' : 'bg-success-default'
        }`}
      />
      <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
        {strings('predict_next.up_down.live')}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={isFinal ? TextColor.ErrorDefault : TextColor.SuccessDefault}
        style={TABULAR_NUMS}
        testID={UpDownEventBodyTestIds.COUNTDOWN_TIMER}
      >
        {timer}
      </Text>
    </Box>
  );
};
