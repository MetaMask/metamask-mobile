export const PredictEventScreenTestIds = {
  VIEW: 'predict-next-event',
  BACK: 'predict-next-event-back',
  TITLE: 'predict-next-event-title',
  CATEGORY: 'predict-next-event-category',
  LOADING: 'predict-next-event-loading',
  ERROR: 'predict-next-event-error',
  ERROR_MESSAGE: 'predict-next-event-error-message',
  RETRY: 'predict-next-event-retry',
  STANDARD_HEADER: 'predict-next-event-standard-header',
  IMAGE: 'predict-next-event-image',
  GAME_HEADER: 'predict-next-event-game-header',
  GAME_STATUS_COLUMN: 'predict-next-event-game-status-column',
  GAME_STATUS: 'predict-next-event-game-status',
  GAME_METADATA: 'predict-next-event-game-metadata',
  LIVE_DOT: 'predict-next-event-game-live-dot',
  TENNIS_HEADER: 'predict-next-event-tennis-header',
  TENNIS_TOURNAMENT: 'predict-next-event-tennis-tournament',
  TENNIS_LABELS: 'predict-next-event-tennis-labels',
  TENNIS_STATUS_ROW: 'predict-next-event-tennis-status-row',
  EVENT_RULES_BUTTON: 'predict-next-event-rules-button',
  SHARE_BUTTON: 'predict-next-event-share-button',
  WINDOW_END: 'predict-next-event-window-end',
  WINDOW_INFO_BUTTON: 'predict-next-event-window-info-button',
  PRICE_TO_BEAT: 'predict-next-event-price-to-beat',
  PRICE_TO_BEAT_VALUE: 'predict-next-event-price-to-beat-value',
  team: (selection: 'away' | 'home') => `predict-next-event-team-${selection}`,
  teamLogo: (selection: 'away' | 'home') =>
    `predict-next-event-team-${selection}-logo`,
  teamLogoFallback: (selection: 'away' | 'home') =>
    `predict-next-event-team-${selection}-logo-fallback`,
  teamAbbreviation: (selection: 'away' | 'home') =>
    `predict-next-event-team-${selection}-abbreviation`,
  teamScore: (selection: 'away' | 'home') =>
    `predict-next-event-team-${selection}-score`,
  teamName: (selection: 'away' | 'home') =>
    `predict-next-event-team-${selection}-name`,
  tennisSeed: (selection: 'away' | 'home') =>
    `predict-next-event-tennis-${selection}-seed`,
  tennisServer: (selection: 'away' | 'home') =>
    `predict-next-event-tennis-${selection}-server`,
  tennisPoints: (selection: 'away' | 'home') =>
    `predict-next-event-tennis-${selection}-points`,
  tennisPointsDivider: (selection: 'away' | 'home') =>
    `predict-next-event-tennis-${selection}-points-divider`,
  tennisSet: (selection: 'away' | 'home', index: number) =>
    `predict-next-event-tennis-${selection}-set-${index}`,
  tennisTiebreak: (selection: 'away' | 'home', index: number) =>
    `predict-next-event-tennis-${selection}-set-${index}-tiebreak`,
} as const;
