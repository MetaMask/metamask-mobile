import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

/**
 * Whether the part of the screen that holds window cards is on screen. A
 * surface that keeps cards mounted while they are hidden (Explore keeps its
 * other tabs mounted; the Crypto Feed keeps its live block mounted when it
 * scrolls away) sets it to false, so the cards drop their live work. The
 * default is true: a surface that sets nothing relies on route focus alone.
 */
const LiveWindowVisibilityContext = createContext(true);

export interface LiveWindowVisibilityProviderProps extends PropsWithChildren {
  isVisible: boolean;
}

export const LiveWindowVisibilityProvider = ({
  isVisible,
  children,
}: LiveWindowVisibilityProviderProps) => (
  <LiveWindowVisibilityContext.Provider value={isVisible}>
    {children}
  </LiveWindowVisibilityContext.Provider>
);

/**
 * The one visibility signal for a window card's live work (its `index`
 * watch, the price-to-beat re-read and the roll-over reads): the route is
 * focused and the surface shows the cards (`LiveWindowVisibilityProvider`).
 */
export const useLiveWindowVisible = (): boolean => {
  const isFocused = useIsFocused();
  const isSurfaceVisible = useContext(LiveWindowVisibilityContext);
  return isFocused && isSurfaceVisible;
};

/** An unknown state (before the first report) counts as active. */
const isActiveState = (state: AppStateStatus | null | undefined): boolean =>
  state !== 'background' && state !== 'inactive';

/**
 * Whether the app is in the foreground. Route focus stays true in the
 * background, and timers a hook sets itself are not paused there the way
 * React Query pauses its own intervals.
 */
export const useAppActive = (): boolean => {
  const [isActive, setIsActive] = useState(() =>
    isActiveState(AppState.currentState),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setIsActive(isActiveState(state)),
    );
    // The state can change between the first render and this effect.
    setIsActive(isActiveState(AppState.currentState));
    return () => subscription.remove();
  }, []);
  return isActive;
};
