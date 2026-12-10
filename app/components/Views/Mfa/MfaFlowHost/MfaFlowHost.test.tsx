import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { SlideInDown, SlideInRight } from 'react-native-reanimated';
import type {
  EnrolledCredential,
  VerificationToken,
} from '@metamask/profile-sync-controller/sdk';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import {
  getActiveMfaFlow,
  startMfaFlow,
} from '../../../../util/identity/mfa/engine/activeFlow';
import type {
  MfaControllerAdapter,
  MfaFlowOptions,
  MfaFlowRequest,
  MfaReason,
} from '../../../../util/identity/mfa/engine/types';
import { MfaFlowSelectorsIDs } from '../Mfa.testIds';
import MfaFlowHost from './MfaFlowHost';

const mockRemoveSelf = jest.fn();
const mockBeforeRemove: { listener?: () => void } = {};
// The stack around the modal, whose route key is 'mfa'.
const mockNavState: { routes: { key: string }[] } = { routes: [] };
const mockNavigation = {
  dispatch: (...args: unknown[]) => {
    mockNavState.routes = [];
    mockRemoveSelf(...args);
  },
  getState: () => ({ key: 'stack' }),
  addListener: (event: string, listener: () => void) => {
    if (event === 'beforeRemove') {
      mockBeforeRemove.listener = listener;
    }
    return () => undefined;
  },
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: 'mfa' }),
  useNavigationState: (select: (state: typeof mockNavState) => unknown) =>
    select(mockNavState),
}));

const activeEmail: EnrolledCredential = {
  id: 'email_otp',
  type: 'email_otp',
  status: 'active',
  email: 'a@b.co',
  verified: true,
};

const createController = (
  initialCredentials: EnrolledCredential[] = [],
): MfaControllerAdapter => {
  let credentials = initialCredentials;
  let session: VerificationToken | null = null;
  return {
    refreshEnrolledCredentials: jest.fn(async () => credentials),
    beginCredentialEnrollment: jest.fn(async () => ({
      type: 'email_otp' as const,
      flowId: 'enroll-1',
      expiresAt: Date.now(),
    })),
    completeCredentialEnrollment: jest.fn(async () => {
      credentials = [activeEmail];
      return credentials;
    }),
    beginCredentialVerification: jest.fn(async () => ({
      type: 'email_otp' as const,
      flowId: 'verify-1',
      expiresAt: Date.now(),
    })),
    completeCredentialVerification: jest.fn(async () => {
      session = {
        accessToken: 'token',
        expiresIn: 900,
        obtainedAt: Date.now(),
        claims: { sub: 'profile', amr: ['email_otp'], exp: 0 },
      };
      return session;
    }),
    getVerificationToken: jest.fn(async () => session),
    clearVerificationSession: jest.fn(async () => {
      session = null;
    }),
  };
};

const start = async (
  request: MfaFlowRequest,
  controller: MfaControllerAdapter,
  passkey?: MfaFlowOptions['passkey'],
  reason: MfaReason = {
    operation: 'qa.test',
    enrollDescription: 'Why we ask',
  },
) => {
  const outcome = startMfaFlow({
    request,
    reason,
    platform: 'mobile',
    controller,
    passkey,
  }).then(
    (value) => ({ ok: true as const, value }),
    (error) => ({ ok: false as const, code: error.mfaCode }),
  );
  await act(async () => undefined);
  return { outcome };
};

const renderHost = () => renderWithProvider(<MfaFlowHost />, { state: {} });

describe('MfaFlowHost', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBeforeRemove.listener = undefined;
    mockNavState.routes = [{ key: 'mfa' }];
  });

  afterEach(async () => {
    await act(async () => getActiveMfaFlow()?.dispatch({ type: 'cancel' }));
  });

  it.each([
    ['card', 'card', SlideInRight],
    ['default modal', undefined, SlideInDown],
  ] as const)(
    'uses the %s transition for full-screen steps',
    async (_label, presentation, transition) => {
      const { outcome } = await start(
        { kind: 'enroll', method: 'email_otp' },
        createController(),
        undefined,
        { operation: 'qa.test', presentation },
      );

      const { getByTestId, unmount } = renderHost();

      expect(
        getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-emailEntry`).props
          .entering,
      ).toBe(transition);

      await act(async () => getActiveMfaFlow()?.dispatch({ type: 'cancel' }));
      await outcome;
      unmount();
    },
  );

  it('runs email setup from entry to the code, then resolves and closes', async () => {
    const controller = createController();
    const { outcome } = await start(
      { kind: 'enroll', method: 'email_otp' },
      controller,
    );
    const { getByTestId } = renderHost();

    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-emailEntry`),
    ).toBeOnTheScreen();
    fireEvent.changeText(
      getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT),
      ' new@b.co ',
    );
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });

    expect(controller.beginCredentialEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'email_otp', email: 'new@b.co' }),
    );
    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-otp`),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
    });
    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-emailEntry`),
    ).toBeOnTheScreen();
    expect(getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT).props.value).toBe(
      'new@b.co',
    );
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });
    expect(controller.beginCredentialEnrollment).toHaveBeenCalledTimes(1);
    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-otp`),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.changeText(
        getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
        '123456',
      );
    });

    expect(controller.completeCredentialEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        flowId: 'enroll-1',
        proof: { type: 'email_otp', code: '123456' },
      }),
    );
    expect(await outcome).toEqual({
      ok: true,
      value: { credentials: [activeEmail], emailCode: '123456' },
    });
    expect(mockRemoveSelf).toHaveBeenCalledTimes(1);
    expect(mockRemoveSelf).toHaveBeenCalledWith({
      type: 'POP',
      payload: { count: 1 },
      target: 'stack',
    });
  });

  it('sets up email without an intro, then verifies it and returns the token', async () => {
    const controller = createController();
    const { outcome } = await start(
      {
        kind: 'verifyOrEnroll',
        methods: ['email_otp'],
        verifyWith: 'email_otp',
      },
      controller,
    );
    const { getByTestId } = renderHost();

    fireEvent.changeText(
      getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT),
      'a@b.co',
    );
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });
    await act(async () => {
      fireEvent.changeText(
        getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
        '111111',
      );
    });

    expect(getByTestId(MfaFlowSelectorsIDs.CODE_INPUT).props.value).toBe('');
    await act(async () => {
      fireEvent.changeText(
        getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
        '222222',
      );
    });

    expect(controller.completeCredentialVerification).toHaveBeenCalledWith(
      expect.objectContaining({
        flowId: 'verify-1',
        proof: { type: 'email_otp', code: '222222' },
      }),
    );
    const result = await outcome;
    expect(result.ok && result.value.token?.claims.amr).toEqual(['email_otp']);
  });

  it('returns to authenticator setup from its code screen', async () => {
    const controller = createController();
    controller.beginCredentialEnrollment = jest.fn(async () => ({
      type: 'totp' as const,
      flowId: 'enroll-1',
      secret: 'JBSWY3DPEHPK3PXP',
      qrCode: 'data:image/png;base64,QR',
      setupUri: 'otpauth://totp/MetaMask?secret=JBSWY3DPEHPK3PXP',
      expiresAt: Date.now(),
    }));
    await start({ kind: 'enroll', method: 'totp' }, controller);
    const { getByTestId, getByText } = renderHost();

    expect(getByText('Set up authenticator app')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });
    expect(getByText('Enter your verification code')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
    });

    expect(getByText('Set up authenticator app')).toBeOnTheScreen();
    expect(mockRemoveSelf).not.toHaveBeenCalled();
  });

  it('returns to the setup with Android back from its code screen', async () => {
    type BackPressHandler = Parameters<typeof BackHandler.addEventListener>[1];
    const handlers: BackPressHandler[] = [];
    jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        handlers.push(handler);
        return {
          remove: () => {
            handlers.splice(handlers.indexOf(handler), 1);
          },
        };
      });
    await start({ kind: 'enroll', method: 'email_otp' }, createController());
    const { getByTestId, getByText } = renderHost();
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });
    await act(async () => {
      fireEvent.changeText(
        getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT),
        'a@b.co',
      );
    });
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.PRIMARY_BUTTON));
    });
    expect(getByText('Enter your verification code')).toBeOnTheScreen();
    // The newest listener runs first: this screen's.
    const onBack = handlers[handlers.length - 1];

    let handled: boolean | null | undefined;
    await act(async () => {
      handled = onBack({ type: 'hardwareBackPress', timeStamp: 0 });
    });

    expect(handled).toBe(true);
    expect(getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT)).toBeOnTheScreen();
    expect(handlers).not.toContain(onBack);
    expect(mockRemoveSelf).not.toHaveBeenCalled();
  });

  describe('back from a code chosen on the picker', () => {
    const activeTotp: EnrolledCredential = {
      id: 'totp',
      type: 'totp',
      status: 'active',
    };

    const openEmailCode = async () => {
      const { outcome } = await start(
        {
          kind: 'verifyOrEnroll',
          methods: ['email_otp', 'totp'],
          verifyWith: ['email_otp', 'totp'],
        },
        createController([activeEmail, activeTotp]),
      );
      const rendered = renderHost();
      await act(async () => {
        fireEvent.press(
          rendered.getByTestId(
            `${MfaFlowSelectorsIDs.PICKER_OPTION}-email_otp`,
          ),
        );
      });
      expect(
        rendered.getByText('Enter your verification code'),
      ).toBeOnTheScreen();
      return { outcome, ...rendered };
    };

    it('returns to the picker with the back arrow', async () => {
      const { getByTestId } = await openEmailCode();

      await act(async () => {
        fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
      });

      expect(
        getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-picker`),
      ).toBeOnTheScreen();
      expect(mockRemoveSelf).not.toHaveBeenCalled();
    });

    it('returns to the picker with Android back', async () => {
      type BackPressHandler = Parameters<
        typeof BackHandler.addEventListener
      >[1];
      const handlers: BackPressHandler[] = [];
      jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation((_event, handler) => {
          handlers.push(handler);
          return {
            remove: () => {
              handlers.splice(handlers.indexOf(handler), 1);
            },
          };
        });
      const { getByTestId } = await openEmailCode();
      const onBack = handlers[handlers.length - 1];

      let handled: boolean | null | undefined;
      await act(async () => {
        handled = onBack({ type: 'hardwareBackPress', timeStamp: 0 });
      });

      expect(handled).toBe(true);
      expect(
        getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-picker`),
      ).toBeOnTheScreen();
      expect(handlers).not.toContain(onBack);
      expect(mockRemoveSelf).not.toHaveBeenCalled();
    });

    it('cancels from the code of the only method', async () => {
      const { outcome } = await start(
        {
          kind: 'verifyOrEnroll',
          methods: ['email_otp'],
          verifyWith: ['email_otp'],
        },
        createController([activeEmail]),
      );
      const { getByTestId, getByText } = renderHost();
      expect(getByText('Enter your verification code')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
      });

      expect(await outcome).toEqual({ ok: false, code: 'flow_cancelled' });
      expect(mockRemoveSelf).toHaveBeenCalledTimes(1);
    });
  });

  it('rejects with flow_cancelled when the user closes it', async () => {
    const { outcome } = await start(
      { kind: 'enroll', method: 'email_otp' },
      createController(),
    );
    const { getByTestId } = renderHost();

    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
    });

    expect(await outcome).toEqual({ ok: false, code: 'flow_cancelled' });
    expect(mockRemoveSelf).toHaveBeenCalledTimes(1);
  });

  it('asks how to verify in a sheet, and cancels when the sheet closes', async () => {
    const { outcome } = await start(
      {
        kind: 'verifyOrEnroll',
        methods: ['email_otp', 'passkey'],
        verifyWith: ['email_otp', 'passkey'],
      },
      createController([
        activeEmail,
        { id: 'passkey', type: 'passkey', status: 'active' },
      ]),
      { create: jest.fn(), get: jest.fn() },
    );
    const { getByTestId } = renderHost();

    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-picker`),
    ).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.CLOSE_BUTTON));
    });

    expect(await outcome).toEqual({ ok: false, code: 'flow_cancelled' });
  });

  it('closes itself when no flow is running', async () => {
    renderHost();

    await waitFor(() => expect(mockRemoveSelf).toHaveBeenCalledTimes(1));
  });

  it('cancels as soon as the screen starts going away, without going back twice', async () => {
    const { outcome } = await start(
      { kind: 'enroll', method: 'email_otp' },
      createController(),
    );
    renderHost();

    await act(async () => {
      mockNavState.routes = [];
      mockBeforeRemove.listener?.();
    });

    expect(await outcome).toEqual({ ok: false, code: 'flow_cancelled' });
    expect(mockRemoveSelf).not.toHaveBeenCalled();
  });

  it('keeps the last step on screen while it closes', async () => {
    const { outcome } = await start(
      { kind: 'enroll', method: 'email_otp' },
      createController(),
    );
    const { getByTestId } = renderHost();

    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
    });

    expect(await outcome).toEqual({ ok: false, code: 'flow_cancelled' });
    expect(getActiveMfaFlow()).toBeUndefined();
    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-emailEntry`),
    ).toBeOnTheScreen();
  });

  it('leaves a newer flow alone while it is still closing', async () => {
    const first = await start(
      { kind: 'enroll', method: 'email_otp' },
      createController(),
    );
    const { getByTestId, queryByText, unmount } = renderHost();
    await act(async () => {
      fireEvent.press(getByTestId(MfaFlowSelectorsIDs.BACK_BUTTON));
    });
    expect(await first.outcome).toEqual({ ok: false, code: 'flow_cancelled' });

    await act(async () => {
      startMfaFlow({
        request: { kind: 'verifyOrEnroll', methods: ['email_otp'] },
        reason: { operation: 'qa.next', enrollDescription: 'Next reason' },
        platform: 'mobile',
        controller: createController(),
      }).catch(() => undefined);
    });
    const next = getActiveMfaFlow();
    expect(queryByText('Next reason')).toBeNull();
    expect(
      getByTestId(`${MfaFlowSelectorsIDs.CONTAINER}-emailEntry`),
    ).toBeOnTheScreen();

    await act(async () => unmount());

    expect(getActiveMfaFlow()).toBe(next);
  });

  it('shows a flow that starts before it begins closing, from a clean step', async () => {
    const first = await start(
      { kind: 'enroll', method: 'email_otp' },
      createController(),
    );
    const { getByTestId } = renderHost();
    fireEvent.changeText(
      getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT),
      'typed@b.co',
    );
    let second: ReturnType<typeof getActiveMfaFlow>;

    await act(async () => {
      getActiveMfaFlow()?.dispatch({ type: 'cancel' });
      expect(await first.outcome).toEqual({
        ok: false,
        code: 'flow_cancelled',
      });
      startMfaFlow({
        request: { kind: 'enroll', method: 'email_otp' },
        reason: { operation: 'qa.next' },
        platform: 'mobile',
        controller: createController(),
      }).catch(() => undefined);
      second = getActiveMfaFlow();
    });

    expect(getByTestId(MfaFlowSelectorsIDs.EMAIL_INPUT).props.value).toBe('');
    expect(mockRemoveSelf).not.toHaveBeenCalled();
    expect(getActiveMfaFlow()).toBe(second);
  });
});
