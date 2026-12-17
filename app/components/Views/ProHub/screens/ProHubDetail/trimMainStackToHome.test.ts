import type { NavigationState } from '@react-navigation/native';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { trimMainStackToHome } from './trimMainStackToHome';

const buildState = (mainRoutes: { key: string; name: string }[]) =>
  ({
    index: 1,
    routes: [
      {
        key: 'main',
        name: Routes.ONBOARDING.HOME_NAV,
        state: { index: mainRoutes.length - 1, routes: mainRoutes },
      },
      { key: 'hub', name: Routes.PRO_HUB.ROOT },
    ],
  }) as unknown as NavigationState;

const runTrim = (state: NavigationState) => {
  const dispatch = jest.fn();
  const getState = jest.fn(() => state);
  trimMainStackToHome({ dispatch, getState } as unknown as AppNavigationProp);
  if (dispatch.mock.calls.length === 0) {
    return { dispatch, payload: undefined };
  }
  const getAction = dispatch.mock.calls[0][0] as (current: NavigationState) => {
    payload: NavigationState;
  };
  return { dispatch, payload: getAction(state).payload };
};

describe('trimMainStackToHome', () => {
  it('removes the screens above Home and keeps Pro Hub on top', () => {
    const { dispatch, payload } = runTrim(
      buildState([
        { key: 'home', name: Routes.HOME_TABS },
        { key: 'menu', name: 'SettingsView' },
      ]),
    );

    expect(dispatch).toHaveBeenCalledTimes(1);
    const main = payload?.routes[0] as unknown as {
      state: { index: number; routes: { name: string }[] };
    };
    expect(main.state.routes.map((route) => route.name)).toEqual([
      Routes.HOME_TABS,
    ]);
    expect(main.state.index).toBe(0);
    expect(payload?.routes[1].name).toBe(Routes.PRO_HUB.ROOT);
  });

  it('does not reset the stack when Home is already on top', () => {
    const { dispatch } = runTrim(
      buildState([{ key: 'home', name: Routes.HOME_TABS }]),
    );

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does not reset the stack when Home is not in it', () => {
    const { dispatch } = runTrim(buildState([{ key: 'x', name: 'Other' }]));

    expect(dispatch).not.toHaveBeenCalled();
  });
});
