import '../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import notifee, { AuthorizationStatus } from '@notifee/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import Engine from '../../../core/Engine';
import OAuthService from '../../../core/OAuthService/OAuthService';
import { PUSH_PRE_PROMPT_SHOWN, TRUE } from '../../../constants/storage';
import storageWrapper from '../../../store/storage-wrapper';
import { mockNotifeeAuthorization } from '../../../../tests/component-view/presets/notifications';
import { createEngineStateHarness } from '../../../../tests/component-view/helpers/createEngineStateHarness';
import { getRouteProbeTestId } from '../../../../tests/component-view/render';
import { analytics } from '../../../util/analytics/analytics';
import { MetaMetricsEvents } from '../../../core/Analytics';
import Routes from '../../../constants/navigation/Routes';
import { filterTrackedEvents } from '../../../../tests/component-view/helpers/analytics';
import { renderOnboardingNotificationPermission } from '../../../../tests/component-view/renderers/onboardingNotificationPermission';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { OnboardingNotificationPermissionTestIds as IDs } from './OnboardingNotificationPermission.testIds';

const setupErrorToast = {
  title: strings('notifications.push_onboarding.onboarding.setup_error'),
  severity: ToastSeverity.Danger,
  hasNoTimeout: false,
};

describeForPlatforms('onboarding notification consent', () => {
  beforeEach(async () => {
    jest.mocked(toast).mockClear();
    jest
      .mocked(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      )
      .mockReset()
      .mockResolvedValue(undefined);
    jest.mocked(notifee.requestPermission).mockReset();
    await storageWrapper.removeItem(PUSH_PRE_PROMPT_SHOWN);
    Engine.context.KeyringController.state.isUnlocked = true;
    Object.assign(Engine.context.AuthenticationController, {
      state: { isSignedIn: true },
      performSignIn: jest.fn(),
    });
    Engine.context.NotificationServicesController.state.isUpdatingMetamaskNotifications = false;
    mockNotifeeAuthorization(AuthorizationStatus.AUTHORIZED);
  });

  afterEach(async () => {
    await storageWrapper.removeItem(PUSH_PRE_PROMPT_SHOWN);
  });

  it.each([
    { label: 'declined', hasMarketingConsent: false },
    { label: 'accepted', hasMarketingConsent: true },
  ])(
    'enables existing OS permission only after explicit consent when marketing is $label',
    async ({ hasMarketingConsent }) => {
      const view = renderOnboardingNotificationPermission({
        hasMarketingConsent,
      });
      const enable = await view.findByTestId(IDs.ENABLE_BUTTON);
      expect(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.press(enable);
      });

      await waitFor(() => expect(view.onComplete).toHaveBeenCalledTimes(1));
      expect(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).toHaveBeenCalledWith({
        hasMarketingConsent,
        productAnnouncementEnabled: true,
        registerPushNotifications: true,
      });
      expect(view.store.getState().security.dataCollectionForMarketing).toBe(
        hasMarketingConsent,
      );
      expect(await storageWrapper.getItem(PUSH_PRE_PROMPT_SHOWN)).toBe(TRUE);
      expect(notifee.requestPermission).not.toHaveBeenCalled();
    },
  );

  it('does not sync marketing consent to the auth server when a social-login user declined', async () => {
    const updateMarketingOptInStatus = jest.spyOn(
      OAuthService,
      'updateMarketingOptInStatus',
    );
    try {
      const view = renderOnboardingNotificationPermission({
        isSocialLogin: true,
      });
      const enable = await view.findByTestId(IDs.ENABLE_BUTTON);

      await act(async () => {
        fireEvent.press(enable);
      });

      await waitFor(() => expect(view.onComplete).toHaveBeenCalledTimes(1));
      expect(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).toHaveBeenCalledWith({
        hasMarketingConsent: false,
        productAnnouncementEnabled: true,
        registerPushNotifications: true,
      });
      expect(view.store.getState().security.dataCollectionForMarketing).toBe(
        false,
      );
      expect(updateMarketingOptInStatus).not.toHaveBeenCalled();
    } finally {
      updateMarketingOptInStatus.mockRestore();
    }
  });

  it('records Skip without enabling services or marketing', async () => {
    const view = renderOnboardingNotificationPermission();
    const skip = await view.findByTestId(IDs.SKIP_BUTTON);

    await act(async () => {
      fireEvent.press(skip);
    });

    expect(view.onComplete).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.NotificationServicesController.enableMetamaskNotifications,
    ).not.toHaveBeenCalled();
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );
    expect(await storageWrapper.getItem(PUSH_PRE_PROMPT_SHOWN)).toBe(TRUE);
  });

  it('waits for an unlocked wallet before allowing Enable', async () => {
    const view = renderOnboardingNotificationPermission({ isUnlocked: false });
    const enable = await view.findByTestId(IDs.ENABLE_BUTTON);
    expect(enable).toBeDisabled();

    await act(async () => {
      fireEvent.press(enable);
    });

    expect(view.onComplete).not.toHaveBeenCalled();
    expect(
      Engine.context.NotificationServicesController.enableMetamaskNotifications,
    ).not.toHaveBeenCalled();
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );

    const keyring = createEngineStateHarness(view.store, 'KeyringController');
    try {
      await act(async () => {
        keyring.publish({
          ...view.store.getState().engine.backgroundState.KeyringController,
          isUnlocked: true,
        });
      });
      await waitFor(() =>
        expect(view.getByTestId(IDs.ENABLE_BUTTON)).toBeEnabled(),
      );

      await act(async () => {
        fireEvent.press(view.getByTestId(IDs.ENABLE_BUTTON));
      });

      expect(view.onComplete).toHaveBeenCalledTimes(1);
      expect(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).toHaveBeenCalledTimes(1);
    } finally {
      keyring.cleanup();
    }
  });

  it('leaves notifications and marketing unchanged after native denial', async () => {
    mockNotifeeAuthorization(AuthorizationStatus.NOT_DETERMINED);
    mockNotifeeAuthorization(AuthorizationStatus.DENIED, 'requestPermission');
    const view = renderOnboardingNotificationPermission();
    const enable = await view.findByTestId(IDs.ENABLE_BUTTON);

    await act(async () => {
      fireEvent.press(enable);
    });

    expect(notifee.requestPermission).toHaveBeenCalledTimes(1);
    expect(view.onComplete).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.NotificationServicesController.enableMetamaskNotifications,
    ).not.toHaveBeenCalled();
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );
    expect(await storageWrapper.getItem(PUSH_PRE_PROMPT_SHOWN)).toBe(TRUE);
  });

  it('allows retry after setup fails without granting marketing consent', async () => {
    jest
      .mocked(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      )
      .mockRejectedValueOnce(new Error('setup failed'));
    const view = renderOnboardingNotificationPermission();
    const enable = await view.findByTestId(IDs.ENABLE_BUTTON);

    await act(async () => {
      fireEvent.press(enable);
    });

    await waitFor(() => expect(toast).toHaveBeenCalledWith(setupErrorToast));
    expect(view.onComplete).not.toHaveBeenCalled();
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );

    await act(async () => {
      fireEvent.press(view.getByTestId(IDs.ENABLE_BUTTON));
    });

    expect(view.onComplete).toHaveBeenCalledTimes(1);
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );
  });

  it('reports the OS prompt once when setup is retried after permission is granted', async () => {
    mockNotifeeAuthorization(AuthorizationStatus.NOT_DETERMINED);
    mockNotifeeAuthorization(
      AuthorizationStatus.AUTHORIZED,
      'requestPermission',
    );
    jest
      .mocked(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      )
      .mockRejectedValueOnce(new Error('setup failed'));
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    try {
      const view = renderOnboardingNotificationPermission();
      const enable = await view.findByTestId(IDs.ENABLE_BUTTON);

      await act(async () => {
        fireEvent.press(enable);
      });
      await waitFor(() => expect(toast).toHaveBeenCalledWith(setupErrorToast));

      await act(async () => {
        fireEvent.press(view.getByTestId(IDs.ENABLE_BUTTON));
      });

      expect(view.onComplete).toHaveBeenCalledTimes(1);
      expect(notifee.requestPermission).toHaveBeenCalledTimes(1);
      expect(
        filterTrackedEvents(
          trackEvent,
          MetaMetricsEvents.OS_PUSH_NOTIFICATION_BUTTON_CLICKED.category,
        ),
      ).toHaveLength(1);
    } finally {
      trackEvent.mockRestore();
    }
  });

  it.each([
    { label: 'Enable', buttonId: IDs.ENABLE_BUTTON },
    { label: 'Skip', buttonId: IDs.SKIP_BUTTON },
  ])(
    'continues to the interest questionnaire after $label',
    async ({ buttonId }) => {
      const view = renderOnboardingNotificationPermission({
        shouldShowQuestionnaire: true,
      });
      const button = await view.findByTestId(buttonId);

      await act(async () => {
        fireEvent.press(button);
      });

      expect(
        await view.findByTestId(
          getRouteProbeTestId(Routes.ONBOARDING.INTEREST_QUESTIONNAIRE),
        ),
      ).toBeOnTheScreen();
      expect(view.onComplete).not.toHaveBeenCalled();
    },
  );

  it('finishes sign-in after explicit Enable before enabling services', async () => {
    Engine.context.AuthenticationController.state.isSignedIn = false;
    const signIn = jest.fn(async () => {
      Engine.context.AuthenticationController.state.isSignedIn = true;
    });
    Object.assign(Engine.context.AuthenticationController, {
      performSignIn: signIn,
    });
    const view = renderOnboardingNotificationPermission({ isSignedIn: false });
    const enable = await view.findByTestId(IDs.ENABLE_BUTTON);

    await act(async () => {
      fireEvent.press(enable);
    });

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(view.onComplete).toHaveBeenCalledTimes(1);
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );
    expect(signIn.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).mock.invocationCallOrder[0],
    );
  });
});
