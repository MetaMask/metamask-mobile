export const EventCardTestIds = {
  /** Distinct from the root prefix used to collect Event cards. */
  background: (venueId: string, eventId: string) =>
    `predict-next-event-background-${venueId}-${eventId}`,
  /** The row's event-opening target, separate from the quote pill. */
  outcomeContent: (quoteTestId: string) => `${quoteTestId}-content`,
  trendingHeaderContent: (eventId: string) =>
    `predict-next-event-header-${eventId}-content`,
} as const;
