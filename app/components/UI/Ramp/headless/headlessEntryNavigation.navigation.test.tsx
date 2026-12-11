import React, { useEffect, useRef } from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import {
  CommonActions,
  NavigationContainer,
  createNavigationContainerRef,
  useNavigation,
  type NavigationContainerRefWithCurrent,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import Routes from '../../../../constants/navigation/Routes';
import HeadlessHost from '../Views/HeadlessHost/HeadlessHost';
import { dismissHeadlessFlow } from './headlessEntryNavigation';
import {
  __resetSessionRegistryForTests,
  closeSession,
  createSession,
  getSession,
} from './sessionRegistry';

// Integration test against REAL React Navigation state (native-stack, like
// production): Main stack -> HEADLESS_ENTRY -> TOKEN_SELECTION_ROOT -> inner
// stack with the real HeadlessHost at its base. Asserts which main-stack
// routes survive each headless teardown path.

type ScreenNavigation = NavigationProp<ParamListBase>;
type ContinueWithQuoteImpl = (
  navigation: ScreenNavigation,
  sessionId: string,
) => Promise<void>;

let mockContinueWithQuoteImpl: ContinueWithQuoteImpl;

jest.mock('../hooks/useContinueWithQuote', () => {
  const { useNavigation: mockUseNavigation } = jest.requireActual(
    '@react-navigation/native',
  );
  return {
    __esModule: true,
    default: () => {
      const navigation = mockUseNavigation();
      return {
        continueWithQuote: async (
          _quote: unknown,
          ctx: { headlessSessionId: string },
        ) => mockContinueWithQuoteImpl(navigation, ctx.headlessSessionId),
      };
    },
  };
});
jest.mock('../hooks/useRampAccountAddress', () => ({
  __esModule: true,
  default: () => '0xabc',
}));
jest.mock('../hooks/useRampsUserRegion', () => ({
  useRampsUserRegion: () => ({ userRegion: null }),
}));
jest.mock('../hooks/useRampsPaymentMethods', () => ({
  useRampsPaymentMethods: () => ({ paymentMethods: [] }),
}));
jest.mock('../hooks/useRampScreenPerformance', () => ({
  useRampScreenPerformance: jest.fn(),
}));
jest.mock('./useHeadlessBuy', () => ({
  getChainIdFromAssetId: () => 'eip155:1',
}));
jest.mock('../hooks/useAnalytics', () => ({
  __esModule: true,
  default: () => jest.fn(),
}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));
jest.mock('../../../hooks/useStyles', () => ({
  useStyles: () => ({ styles: { container: {} } }),
}));

const MainStack = createNativeStackNavigator();
const EntryStack = createNativeStackNavigator();
const InnerStack = createNativeStackNavigator();

const CHECKOUT = 'FakeCheckout';
const OTP_CODE = 'FakeOtpCode';
const SIBLING_MODAL = 'SiblingModal';
const CONSUMER_RESULT = 'ConsumerResult';

const Probe = ({ label }: { label: string }) => <Text>{label}</Text>;

let mockCheckoutNavigation: ScreenNavigation | undefined;

// Mirrors Checkout's `closeHeadlessOnUnmountRef`: a live session is closed
// as user_dismissed and HEADLESS_ENTRY is dismissed when the sheet unmounts.
const FakeCheckout = ({
  route,
}: {
  route: { params: { headlessSessionId: string } };
}) => {
  const navigation = useNavigation<ScreenNavigation>();
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;
  mockCheckoutNavigation = navigation;
  const { headlessSessionId } = route.params;
  useEffect(
    () => () => {
      if (!getSession(headlessSessionId)) {
        return;
      }
      closeSession(headlessSessionId, { reason: 'user_dismissed' });
      dismissHeadlessFlow(navigationRef.current);
    },
    [headlessSessionId],
  );
  return <Probe label="checkout" />;
};

let mockOtpCodeNavigation: ScreenNavigation | undefined;

const FakeOtpCode = () => {
  mockOtpCodeNavigation = useNavigation<ScreenNavigation>();
  return <Probe label="otp-code" />;
};

const InnerRoutes = () => (
  <InnerStack.Navigator screenOptions={{ headerShown: false }}>
    <InnerStack.Screen
      name={Routes.RAMP.HEADLESS_HOST}
      component={HeadlessHost}
    />
    <InnerStack.Screen name={CHECKOUT} component={FakeCheckout as never} />
    <InnerStack.Screen name={OTP_CODE} component={FakeOtpCode} />
  </InnerStack.Navigator>
);

const EntryRoutes = () => (
  <EntryStack.Navigator screenOptions={{ headerShown: false }}>
    <EntryStack.Screen
      name={Routes.RAMP.TOKEN_SELECTION_ROOT}
      component={InnerRoutes}
    />
  </EntryStack.Navigator>
);

type RootRef = NavigationContainerRefWithCurrent<ReactNavigation.RootParamList>;

const renderApp = (): RootRef => {
  const ref = createNavigationContainerRef();
  render(
    <NavigationContainer ref={ref}>
      <MainStack.Navigator screenOptions={{ headerShown: false }}>
        <MainStack.Screen name="Home">
          {() => <Probe label="home" />}
        </MainStack.Screen>
        <MainStack.Screen name="Caller">
          {() => <Probe label="caller" />}
        </MainStack.Screen>
        <MainStack.Screen
          name={Routes.RAMP.HEADLESS_ENTRY}
          component={EntryRoutes}
          options={{ presentation: 'transparentModal' }}
        />
        <MainStack.Screen
          name={SIBLING_MODAL}
          options={{ presentation: 'transparentModal' }}
        >
          {() => <Probe label="sibling" />}
        </MainStack.Screen>
        <MainStack.Screen name={CONSUMER_RESULT}>
          {() => <Probe label="consumer-result" />}
        </MainStack.Screen>
      </MainStack.Navigator>
    </NavigationContainer>,
  );
  return ref;
};

const mainRouteNames = (ref: RootRef) =>
  ref.getRootState().routes.map((route) => route.name);

const headlessEntryKey = (ref: RootRef) =>
  ref
    .getRootState()
    .routes.find((route) => route.name === Routes.RAMP.HEADLESS_ENTRY)?.key;

const seedSession = () => {
  const callbacks = {
    onOrderCreated: jest.fn(),
    onError: jest.fn(),
    onClose: jest.fn(),
  };
  const session = createSession(
    {
      assetId: 'eip155:1/erc20:0x1',
      amount: 10,
      quote: { quote: { paymentMethod: 'pm' } },
    } as never,
    callbacks,
  );
  return { sessionId: session.id, callbacks };
};

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
};

const openCaller = async (ref: RootRef) => {
  await act(async () => {
    ref.dispatch(CommonActions.navigate('Caller'));
  });
};

const openHeadlessEntry = async (ref: RootRef, sessionId: string) => {
  await act(async () => {
    ref.dispatch(
      CommonActions.navigate(Routes.RAMP.HEADLESS_ENTRY, {
        screen: Routes.RAMP.TOKEN_SELECTION_ROOT,
        params: {
          screen: Routes.RAMP.HEADLESS_HOST,
          params: { headlessSessionId: sessionId },
        },
      }),
    );
  });
  await flush();
};

const pushInner = async (ref: RootRef, name: string, params?: object) => {
  await act(async () => {
    ref.dispatch(CommonActions.navigate(name, params));
  });
};

const neverSettles = async () => new Promise<void>(() => undefined);

describe('dismissHeadlessFlow with real navigation', () => {
  beforeEach(() => {
    __resetSessionRegistryForTests();
    mockCheckoutNavigation = undefined;
    mockOtpCodeNavigation = undefined;
    mockContinueWithQuoteImpl = neverSettles;
  });

  it('reads the main stack state through the HEADLESS_ENTRY screen navigation', async () => {
    const { sessionId } = seedSession();
    const ref = renderApp();
    await openCaller(ref);
    await openHeadlessEntry(ref, sessionId);
    await pushInner(ref, CHECKOUT, { headlessSessionId: sessionId });

    const outerState = mockCheckoutNavigation
      ?.getParent()
      ?.getParent()
      ?.getState();

    expect(outerState?.key).toBe(ref.getRootState().key);
    expect(outerState?.routes.map((route) => route.name)).toEqual([
      'Home',
      'Caller',
      Routes.RAMP.HEADLESS_ENTRY,
    ]);
  });

  it('keeps the caller when Checkout is popped on its own', async () => {
    const { sessionId, callbacks } = seedSession();
    const ref = renderApp();
    await openCaller(ref);
    await openHeadlessEntry(ref, sessionId);
    await pushInner(ref, CHECKOUT, { headlessSessionId: sessionId });
    expect(mainRouteNames(ref)).toEqual([
      'Home',
      'Caller',
      Routes.RAMP.HEADLESS_ENTRY,
    ]);

    await act(async () => {
      ref.goBack();
    });
    await flush();

    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);
  });

  it('ignores a dismissal that arrives after HEADLESS_ENTRY is gone', async () => {
    const { sessionId } = seedSession();
    const ref = renderApp();
    await openCaller(ref);
    await openHeadlessEntry(ref, sessionId);
    await pushInner(ref, CHECKOUT, { headlessSessionId: sessionId });
    const checkoutNavigation = mockCheckoutNavigation;
    await act(async () => {
      ref.goBack();
    });
    await flush();
    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);

    await act(async () => {
      expect(dismissHeadlessFlow(checkoutNavigation)).toBe(true);
    });
    await flush();

    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);
  });

  it('removes only HEADLESS_ENTRY when the session fails under a sibling modal', async () => {
    let rejectContinue: (error: Error) => void = () => undefined;
    mockContinueWithQuoteImpl = async () =>
      new Promise<void>((_resolve, reject) => {
        rejectContinue = reject;
      });
    const { sessionId, callbacks } = seedSession();
    const ref = renderApp();
    await openCaller(ref);
    await openHeadlessEntry(ref, sessionId);
    await act(async () => {
      ref.dispatch(CommonActions.navigate(SIBLING_MODAL));
    });
    expect(mainRouteNames(ref)).toEqual([
      'Home',
      'Caller',
      Routes.RAMP.HEADLESS_ENTRY,
      SIBLING_MODAL,
    ]);

    await act(async () => {
      rejectContinue(new Error('quote failed'));
    });
    await flush();

    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller', SIBLING_MODAL]);

    await act(async () => {
      ref.goBack();
    });
    await flush();

    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);
  });

  it('keeps the route a consumer opens from onOrderCreated', async () => {
    const ref = renderApp();
    const { sessionId, callbacks } = seedSession();
    callbacks.onOrderCreated.mockImplementation(() => {
      ref.dispatch(CommonActions.navigate(CONSUMER_RESULT));
    });
    mockContinueWithQuoteImpl = async (navigation, id) => {
      await Promise.resolve();
      getSession(id)?.callbacks.onOrderCreated('order-1');
      closeSession(id, { reason: 'completed' });
      dismissHeadlessFlow(navigation);
    };
    await openCaller(ref);
    await openHeadlessEntry(ref, sessionId);
    await flush();

    expect(callbacks.onOrderCreated).toHaveBeenCalledWith('order-1');
    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller', CONSUMER_RESULT]);
  });

  it('does not remove a newer HEADLESS_ENTRY on a late dismissal from an old session', async () => {
    const first = seedSession();
    const ref = renderApp();
    await openCaller(ref);
    await openHeadlessEntry(ref, first.sessionId);
    await pushInner(ref, CHECKOUT, { headlessSessionId: first.sessionId });
    const firstCheckoutNavigation = mockCheckoutNavigation;
    const firstEntryKey = headlessEntryKey(ref);
    await act(async () => {
      ref.goBack();
    });
    await flush();
    expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);

    const second = seedSession();
    await openHeadlessEntry(ref, second.sessionId);
    const secondEntryKey = headlessEntryKey(ref);
    expect(secondEntryKey).toBeDefined();
    expect(secondEntryKey).not.toBe(firstEntryKey);

    await act(async () => {
      dismissHeadlessFlow(firstCheckoutNavigation);
    });
    await flush();

    expect(mainRouteNames(ref)).toEqual([
      'Home',
      'Caller',
      Routes.RAMP.HEADLESS_ENTRY,
    ]);
    expect(headlessEntryKey(ref)).toBe(secondEntryKey);
    expect(getSession(second.sessionId)).toBeDefined();
  });

  describe('limits check infrastructure failure (rethrown with the session still live)', () => {
    it('closes the overlay when continueWithQuote rejects on the focused Host', async () => {
      mockContinueWithQuoteImpl = async () => {
        await Promise.resolve();
        throw new Error('limits 500');
      };
      const { sessionId, callbacks } = seedSession();
      const ref = renderApp();
      await openCaller(ref);
      await openHeadlessEntry(ref, sessionId);
      await flush();

      expect(callbacks.onError).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(sessionId)).toBeUndefined();
      expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);
    });

    it('closes the overlay when a pushed screen routes back to the Host with nativeFlowError', async () => {
      const { sessionId, callbacks } = seedSession();
      const ref = renderApp();
      await openCaller(ref);
      await openHeadlessEntry(ref, sessionId);
      await pushInner(ref, OTP_CODE);
      const otpNavigation = mockOtpCodeNavigation as ScreenNavigation;

      await act(async () => {
        otpNavigation.navigate(Routes.RAMP.HEADLESS_HOST, {
          headlessSessionId: sessionId,
          nativeFlowError: 'limits 500',
        });
      });
      await flush();

      expect(callbacks.onError).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(sessionId)).toBeUndefined();
      expect(mainRouteNames(ref)).toEqual(['Home', 'Caller']);
    });
  });
});
