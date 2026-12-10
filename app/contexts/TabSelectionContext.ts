import { createContext } from 'react';
import { useNavigationState } from '@react-navigation/native';

/** Selection in the tab navigator, independent of focus in parent stacks. */
export const TabSelectionContext = createContext<boolean | undefined>(
  undefined,
);

/**
 * Reads whether the supplied tab is selected, even when a parent presents a sheet.
 *
 * @param routeKey - The tab screen's route key, before entering its nested stack.
 * @returns Whether that route is selected in the tab navigator.
 */
export function useIsTabRouteSelected(routeKey: string): boolean {
  return useNavigationState(
    (state) => state.routes[state.index]?.key === routeKey,
  );
}
