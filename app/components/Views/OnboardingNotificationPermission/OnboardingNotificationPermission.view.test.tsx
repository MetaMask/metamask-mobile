import '../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import notifee, { AuthorizationStatus } from '@notifee/react-native';
import Engine from '../../../core/Engine';
import { PUSH_PRE_PROMPT_SHOWN, TRUE } from '../../../constants/storage';
import storageWrapper from '../../../store/storage-wrapper';
import { mockNotifeeAuthorization } from '../../../../tests/component-view/presets/notifications';
import { renderOnboardingNotificationPermission } from '../../../../tests/component-view/renderers/onboardingNotificationPermission';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { OnboardingNotificationPermissionTestIds as IDs } from './OnboardingNotificationPermission.testIds';

describeForPlatforms('onboarding notification consent', () => {
  beforeEach(async () => {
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

  it('enables existing OS permission only after explicit consent', async () => {
    const view = renderOnboardingNotificationPermission();
    const enable = await view.findByTestId(IDs.ENABLE_BUTTON);
    expect(
      Engine.context.NotificationServicesController.enableMetamaskNotifications,
    ).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(enable);
    });

    await waitFor(() => expect(view.onComplete).toHaveBeenCalledTimes(1));
    expect(
      Engine.context.NotificationServicesController.enableMetamaskNotifications,
    ).toHaveBeenCalledWith({
      hasMarketingConsent: true,
      productAnnouncementEnabled: true,
      registerPushNotifications: true,
    });
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      true,
    );
    expect(await storageWrapper.getItem(PUSH_PRE_PROMPT_SHOWN)).toBe(TRUE);
    expect(notifee.requestPermission).not.toHaveBeenCalled();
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

    expect(await view.findByTestId(IDs.ERROR)).toBeOnTheScreen();
    expect(view.onComplete).not.toHaveBeenCalled();
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      false,
    );

    await act(async () => {
      fireEvent.press(view.getByTestId(IDs.ENABLE_BUTTON));
    });

    expect(view.onComplete).toHaveBeenCalledTimes(1);
    expect(view.store.getState().security.dataCollectionForMarketing).toBe(
      true,
    );
  });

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
      true,
    );
    expect(signIn.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(
        Engine.context.NotificationServicesController
          .enableMetamaskNotifications,
      ).mock.invocationCallOrder[0],
    );
  });
});
