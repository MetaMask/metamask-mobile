import Routes from '../../../../constants/navigation/Routes';
import {
  dismissHeadlessEntryFromRoot,
  dismissHeadlessFlow,
} from './headlessEntryNavigation';

/**
 * Builds a root navigation ref whose state mirrors production nesting:
 * HEADLESS_ENTRY lives inside the main navigator, never at the root
 * (App stack -> Main -> ... -> HEADLESS_ENTRY -> nested stack -> HEADLESS_HOST).
 */
function buildRootNav({
  hostFocused,
  hostSessionId,
}: {
  hostFocused: boolean;
  hostSessionId?: string;
}) {
  const goBack = jest.fn();
  const headlessEntryRoute = {
    name: Routes.RAMP.HEADLESS_ENTRY,
    key: 'entry-1',
    state: {
      index: 0,
      routes: [
        {
          name: 'RampTokenSelectionRoot',
          key: 'tsr-1',
          state: {
            index: 0,
            routes: [
              {
                name: Routes.RAMP.HEADLESS_HOST,
                key: 'host-1',
                params: hostSessionId
                  ? { headlessSessionId: hostSessionId }
                  : {},
              },
            ],
          },
        },
      ],
    },
  };
  const mainRoutes = [{ name: 'WalletView', key: 'w-1' }, headlessEntryRoute];
  return {
    goBack,
    getState: () => ({
      index: 0,
      routes: [
        {
          name: 'HomeNav',
          key: 'home-1',
          state: {
            index: hostFocused ? 1 : 0,
            routes: mainRoutes,
          },
        },
      ],
    }),
  };
}

describe('dismissHeadlessEntryFromRoot', () => {
  it('pops when the focused leaf is the headless Host for the expected session', () => {
    const nav = buildRootNav({ hostFocused: true, hostSessionId: 'session-1' });

    expect(dismissHeadlessEntryFromRoot(nav, 'session-1')).toBe(true);
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('pops when no expected session id is given', () => {
    const nav = buildRootNav({ hostFocused: true });

    expect(dismissHeadlessEntryFromRoot(nav)).toBe(true);
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('does nothing when the headless Host is not focused', () => {
    const nav = buildRootNav({
      hostFocused: false,
      hostSessionId: 'session-1',
    });

    expect(dismissHeadlessEntryFromRoot(nav, 'session-1')).toBe(false);
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('does not pop an overlay owned by a newer session', () => {
    const nav = buildRootNav({ hostFocused: true, hostSessionId: 'session-2' });

    expect(dismissHeadlessEntryFromRoot(nav, 'session-1')).toBe(false);
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('handles a missing or throwing getState safely', () => {
    expect(dismissHeadlessEntryFromRoot(undefined)).toBe(false);
    expect(
      dismissHeadlessEntryFromRoot({
        getState: () => {
          throw new Error('torn down');
        },
        goBack: jest.fn(),
      }),
    ).toBe(false);
  });
});

describe('dismissHeadlessFlow', () => {
  const buildScreenNavigation = (outer: Record<string, unknown>) => {
    const parentPop = jest.fn();
    const screenGoBack = jest.fn();
    return {
      parentPop,
      screenGoBack,
      navigation: {
        goBack: screenGoBack,
        getParent: () => ({
          pop: parentPop,
          getParent: () => outer,
        }),
      },
    };
  };

  it('dispatches GO_BACK targeted at the main stack when dispatch and getState exist', () => {
    const dispatch = jest.fn();
    const outerGoBack = jest.fn();
    const { navigation, parentPop, screenGoBack } = buildScreenNavigation({
      dispatch,
      getState: () => ({ key: 'main-stack-key', index: 1, routes: [] }),
      goBack: outerGoBack,
    });

    expect(dismissHeadlessFlow(navigation)).toBe(true);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'GO_BACK',
      target: 'main-stack-key',
    });
    expect(outerGoBack).not.toHaveBeenCalled();
    expect(parentPop).not.toHaveBeenCalled();
    expect(screenGoBack).not.toHaveBeenCalled();
  });

  it('falls back to the outer goBack when dispatch or getState is missing', () => {
    const outerGoBack = jest.fn();
    const { navigation } = buildScreenNavigation({ goBack: outerGoBack });

    expect(dismissHeadlessFlow(navigation)).toBe(true);

    expect(outerGoBack).toHaveBeenCalledTimes(1);
  });

  it('falls back to the outer goBack when the outer state has no key', () => {
    const dispatch = jest.fn();
    const outerGoBack = jest.fn();
    const { navigation } = buildScreenNavigation({
      dispatch,
      getState: () => undefined,
      goBack: outerGoBack,
    });

    expect(dismissHeadlessFlow(navigation)).toBe(true);

    expect(dispatch).not.toHaveBeenCalled();
    expect(outerGoBack).toHaveBeenCalledTimes(1);
  });

  it('falls back to the outer pop when the outer navigator has no goBack', () => {
    const outerPop = jest.fn();
    const { navigation } = buildScreenNavigation({ pop: outerPop });

    expect(dismissHeadlessFlow(navigation)).toBe(true);

    expect(outerPop).toHaveBeenCalledTimes(1);
  });

  it('falls back to the parent pop when there is no outer navigator method', () => {
    const { navigation, parentPop } = buildScreenNavigation({});

    expect(dismissHeadlessFlow(navigation)).toBe(true);

    expect(parentPop).toHaveBeenCalledTimes(1);
  });

  it('falls back to the screen goBack when there is no parent navigator', () => {
    const screenGoBack = jest.fn();

    expect(dismissHeadlessFlow({ goBack: screenGoBack })).toBe(true);

    expect(screenGoBack).toHaveBeenCalledTimes(1);
  });

  it('returns false when nothing can dismiss', () => {
    expect(dismissHeadlessFlow(undefined)).toBe(false);
    expect(dismissHeadlessFlow({})).toBe(false);
  });
});
