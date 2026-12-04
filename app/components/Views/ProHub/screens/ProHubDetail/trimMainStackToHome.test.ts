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
  trimMainStackToHome({ dispatch } as unknown as AppNavigationProp);
  const getAction = dispatch.mock.calls[0][0] as (current: NavigationState) => {
    payload: NavigationState;
  };
  return getAction(state).payload;
};

describe('trimMainStackToHome', () => {
  it('removes the screens above Home and keeps Pro Hub on top', () => {
    const result = runTrim(
      buildState([
        { key: 'home', name: Routes.HOME_TABS },
        { key: 'menu', name: 'SettingsView' },
      ]),
    );

    const main = result.routes[0] as unknown as {
      state: { index: number; routes: { name: string }[] };
    };
    expect(main.state.routes.map((route) => route.name)).toEqual([
      Routes.HOME_TABS,
    ]);
    expect(main.state.index).toBe(0);
    expect(result.routes[1].name).toBe(Routes.PRO_HUB.ROOT);
  });

  it('keeps the stack when Home is already on top', () => {
    const result = runTrim(
      buildState([{ key: 'home', name: Routes.HOME_TABS }]),
    );

    const main = result.routes[0] as unknown as {
      state: { routes: unknown[] };
    };
    expect(main.state.routes).toHaveLength(1);
  });

  it('keeps the stack when Home is not in it', () => {
    const result = runTrim(buildState([{ key: 'x', name: 'Other' }]));

    const main = result.routes[0] as unknown as {
      state: { routes: unknown[] };
    };
    expect(main.state.routes).toHaveLength(1);
  });
});
