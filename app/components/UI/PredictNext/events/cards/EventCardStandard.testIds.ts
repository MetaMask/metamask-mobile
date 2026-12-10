export const EventCardStandardTestIds = {
  /** The row's event-opening target, separate from the quote pill. */
  outcomeContent: (quoteTestId: string) => `${quoteTestId}-content`,
  trendingHeaderContent: (eventId: string) =>
    `predict-next-event-header-${eventId}-content`,
} as const;
