import React, { useEffect, useRef } from 'react';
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
  formatSpokenTimeUntil,
  formatWindowTimer,
  getWindowTimeRemainingMs,
  useSharedNowMs,
} from '../../../../events/window';
import { UP_DOWN_FINAL_SECONDS_MS } from './upDownModel';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

const TABULAR_NUMS: TextStyle = { fontVariant: ['tabular-nums'] };

export interface UpDownCountdownProps {
  /** `live`: counts to `until`, the close. `upcoming`: counts to the open. */
  mode: 'live' | 'upcoming';
  until: string;
  /**
   * Called once `until` passes on the shared clock. The page's own close
   * timer can lag a device clock that jumps forward; this keeps them in step.
   */
  onEnd?: () => void;
}

/**
 * The window's countdown as the Polymarket Up/Down page's live time slot
 * shows it: a dot, "Live" and the `MM:SS` time left. In the last 60 seconds
 * the dot and the timer turn red, as on the Up/Down card. Before the open it
 * reads "Opens in" and the time to the open, in grey. Nothing once `until`
 * passes. A screen reader says the pill as one status line, with the same
 * labels and spoken time as the Up/Down card. The only part of the page that
 * reads the shared one-second clock, so the rest of the page does not
 * re-render each second.
 */
export const UpDownCountdown = ({
  mode,
  until,
  onEnd,
}: UpDownCountdownProps) => {
  const nowMs = useSharedNowMs();
  const remainingMs = getWindowTimeRemainingMs({ endsAt: until }, nowMs);
  const hasEnded = remainingMs === 0;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  useEffect(() => {
    if (hasEnded) {
      onEndRef.current?.();
    }
  }, [hasEnded, until]);

  if (remainingMs === undefined || hasEnded) {
    return null;
  }
  const timer = formatWindowTimer(remainingMs);

  if (mode === 'upcoming') {
    return (
      <Box
        twClassName="flex-row items-center gap-2 self-start rounded-full border border-muted bg-muted px-3 py-2"
        accessible
        accessibilityLabel={strings(
          'predict_next.up_down.status_upcoming_accessibility_label',
          { time: formatSpokenTimeUntil(remainingMs) },
        )}
        testID={UpDownEventBodyTestIds.COUNTDOWN}
      >
        <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
          {strings('predict_next.up_down.opens_in')}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          style={TABULAR_NUMS}
          testID={UpDownEventBodyTestIds.COUNTDOWN_TIMER}
        >
          {timer}
        </Text>
      </Box>
    );
  }

  const isFinal = remainingMs <= UP_DOWN_FINAL_SECONDS_MS;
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
