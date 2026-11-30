/** Test IDs of the Up/Down card, by Event ID. */
const chart = (eventId: string) => `predict-next-up-down-chart-${eventId}`;

export const EventCardUpDownTestIds = {
  /** The card root; the same ID every PredictNext Event card uses. */
  root: (venueId: string, eventId: string) =>
    `predict-next-event-${venueId}-${eventId}`,
  content: (venueId: string, eventId: string) =>
    `predict-next-event-content-${venueId}-${eventId}`,
  title: (eventId: string) => `predict-next-up-down-title-${eventId}`,
  /** The status line: the dot and the timer. */
  status: (eventId: string) => `predict-next-up-down-status-${eventId}`,
  /** The status dot, by phase: `live`, `stale` (an outlined ring) or `closing`. */
  statusDot: (eventId: string, phase: 'live' | 'stale' | 'closing') =>
    `predict-next-up-down-status-dot-${phase}-${eventId}`,
  countdown: (eventId: string) => `predict-next-up-down-countdown-${eventId}`,
  chart,
  chartSkeleton: (eventId: string) => `${chart(eventId)}-skeleton`,
  /** The pill on the target line. */
  delta: (eventId: string) => `${chart(eventId)}-delta`,
  up: (eventId: string) => `predict-next-up-down-up-${eventId}`,
  down: (eventId: string) => `predict-next-up-down-down-${eventId}`,
  volume: (eventId: string) => `predict-next-up-down-volume-${eventId}`,
} as const;
