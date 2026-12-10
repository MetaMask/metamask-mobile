/** Test IDs of the Up/Down card, by Event ID. */
const chart = (eventId: string) => `predict-next-up-down-chart-${eventId}`;

/** The status line's phase (see `getUpDownPhase`). */
export type UpDownPhase =
  | 'live'
  | 'stale'
  | 'closing'
  | 'closingStale'
  | 'paused'
  | 'closed';

export const EventCardUpDownTestIds = {
  /** The card root; the same ID every PredictNext Event card uses. */
  root: (venueId: string, eventId: string) =>
    `predict-next-event-${venueId}-${eventId}`,
  content: (venueId: string, eventId: string) =>
    `predict-next-event-content-${venueId}-${eventId}`,
  /** The title: the card's button for screen readers. */
  header: (eventId: string) => `predict-next-up-down-header-${eventId}`,
  title: (eventId: string) => `predict-next-up-down-title-${eventId}`,
  /** The status line: the dot and the timer. */
  status: (eventId: string) => `predict-next-up-down-status-${eventId}`,
  /** The status dot, by phase; `stale` and `closingStale` are outlined rings. */
  statusDot: (eventId: string, phase: UpDownPhase) =>
    `predict-next-up-down-status-dot-${phase}-${eventId}`,
  countdown: (eventId: string) => `predict-next-up-down-countdown-${eventId}`,
  chart,
  chartSkeleton: (eventId: string) => `${chart(eventId)}-skeleton`,
  /** The pill on the target line. */
  delta: (eventId: string) => `${chart(eventId)}-delta`,
  /** The neutral note in place of the target pill. */
  caption: (eventId: string) => `${chart(eventId)}-caption`,
  up: (eventId: string) => `predict-next-up-down-up-${eventId}`,
  down: (eventId: string) => `predict-next-up-down-down-${eventId}`,
  footer: (eventId: string) => `predict-next-up-down-footer-${eventId}`,
  volume: (eventId: string) => `predict-next-up-down-volume-${eventId}`,
} as const;
