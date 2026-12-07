import React, {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import { PredictNextRoutes } from '../navigation/routes';
import type { PredictAnalyticsScreen } from './sharedProperties';
import type { PredictVisitEntry } from './visitEntry';

/** What a Predict event reads about the visit at the moment it is sent. */
export interface PredictVisitSnapshot {
  entry: PredictVisitEntry;
  screen?: PredictAnalyticsScreen;
}

interface PredictVisit {
  read: () => PredictVisitSnapshot;
}

const PredictVisitContext = createContext<PredictVisit | undefined>(undefined);

const SCREEN_BY_ROUTE: Record<string, PredictAnalyticsScreen> = {
  [PredictNextRoutes.HOME]: 'predict_home',
  [PredictNextRoutes.FEED]: 'predict_feed',
  [PredictNextRoutes.EVENT]: 'predict_event',
  [PredictNextRoutes.SEARCH]: 'predict_search',
  [PredictNextRoutes.PORTFOLIO]: 'predict_portfolio',
  [PredictNextRoutes.DEPOSIT]: 'predict_deposit',
  [PredictNextRoutes.WITHDRAW]: 'predict_withdraw',
};

/** The `predict_screen` of a PredictNext route; onboarding has none. */
export const getPredictAnalyticsScreen = (
  routeName: string | undefined,
): PredictAnalyticsScreen | undefined =>
  routeName !== undefined &&
  Object.prototype.hasOwnProperty.call(SCREEN_BY_ROUTE, routeName)
    ? SCREEN_BY_ROUTE[routeName]
    : undefined;

export interface PredictVisitProviderProps {
  entry: PredictVisitEntry;
  /** The focused PredictNext route, read from navigation state when asked. */
  getFocusedRouteName: () => string | undefined;
  children: ReactNode;
}

/**
 * Holds one Predict visit for every screen and sheet below it. The screen is
 * read from navigation when an event is sent, so navigating re-renders
 * nothing and an event sent as a screen mounts already names it.
 */
export const PredictVisitProvider = ({
  entry,
  getFocusedRouteName,
  children,
}: PredictVisitProviderProps) => {
  const visit = useMemo<PredictVisit>(
    () => ({
      read: () => {
        const screen = getPredictAnalyticsScreen(getFocusedRouteName());
        return screen ? { entry, screen } : { entry };
      },
    }),
    [entry, getFocusedRouteName],
  );

  return (
    <PredictVisitContext.Provider value={visit}>
      {children}
    </PredictVisitContext.Provider>
  );
};

/** The current visit, or `undefined` outside Predict. */
export const usePredictVisit = (): PredictVisit | undefined =>
  useContext(PredictVisitContext);
