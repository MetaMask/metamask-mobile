import { AccessibilityInfo } from 'react-native';
import {
  BannerBaseActionButtonLayout,
  toast,
  type ToastOptions,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import {
  showDepositCompletedToast,
  showDepositFailedToast,
  showDepositPendingToast,
  showDepositUnknownToast,
} from './depositToasts';

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

const mockToast = jest.mocked(toast);
const mockDismiss = jest.mocked(toast.dismiss);

const shownToast = (): ToastOptions => mockToast.mock.calls[0][0];

const pressAction = (): void => {
  const { actionButtonOnPress } = shownToast();
  actionButtonOnPress?.(
    {} as Parameters<NonNullable<ToastOptions['actionButtonOnPress']>>[0],
  );
};

describe('depositToasts', () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    announceSpy.mockRestore();
  });

  describe('showDepositPendingToast', () => {
    it('shows the adding funds title with an inline Track action and no time estimate', () => {
      showDepositPendingToast({ onTrack: jest.fn() });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(shownToast()).toEqual(
        expect.objectContaining({
          title: 'Adding funds',
          description: 'Your funds are on their way',
          startAccessory: expect.anything(),
          hasNoTimeout: false,
          actionButtonLabel: 'Track',
          actionButtonLayout: BannerBaseActionButtonLayout.End,
          showCloseButton: false,
        }),
      );
    });

    it('dismisses the toast and calls onTrack when Track is pressed', () => {
      const onTrack = jest.fn();
      showDepositPendingToast({ onTrack });

      pressAction();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onTrack).toHaveBeenCalledTimes(1);
    });

    it('still calls onTrack if toast.dismiss throws when no Toaster is mounted', () => {
      mockDismiss.mockImplementationOnce(() => {
        throw new Error('Toaster not mounted');
      });
      const onTrack = jest.fn();
      showDepositPendingToast({ onTrack });

      pressAction();

      expect(onTrack).toHaveBeenCalledTimes(1);
    });

    it('announces the status to screen readers', () => {
      showDepositPendingToast({ onTrack: jest.fn() });

      expect(announceSpy).toHaveBeenCalledWith(
        'Adding funds. Your funds are on their way',
      );
    });
  });

  describe('showDepositCompletedToast', () => {
    it('shows the ready to trade title with the credited amount', () => {
      showDepositCompletedToast({ amount: '25.50' });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(shownToast()).toEqual({
        title: 'Ready to trade',
        description: '$25.50 added to your balance',
        severity: ToastSeverity.Success,
        hasNoTimeout: false,
        showCloseButton: false,
      });
      expect(announceSpy).toHaveBeenCalledWith(
        'Ready to trade. $25.50 added to your balance',
      );
    });

    it.each(['0', '0.00', 'not-a-number', ''])(
      'shows the account ready description without an amount for amount "%s"',
      (amount) => {
        showDepositCompletedToast({ amount });

        expect(shownToast().description).toBe('Your account is ready');
      },
    );
  });

  describe('showDepositFailedToast', () => {
    it('shows an auto-dismissing Danger toast with Try again when onRetry is given', () => {
      showDepositFailedToast({ onRetry: jest.fn() });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(shownToast()).toEqual({
        title: 'Something went wrong',
        description: "Your account wasn't funded",
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: true,
        actionButtonLabel: 'Try again',
        actionButtonOnPress: expect.any(Function),
      });
      expect(announceSpy).toHaveBeenCalledWith(
        "Something went wrong. Your account wasn't funded",
      );
    });

    it('dismisses the toast and calls onRetry when Try again is pressed', () => {
      const onRetry = jest.fn();
      showDepositFailedToast({ onRetry });

      pressAction();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('shows no Try again action when onRetry is omitted', () => {
      showDepositFailedToast();

      expect(shownToast().actionButtonLabel).toBeUndefined();
      expect(shownToast().actionButtonOnPress).toBeUndefined();
    });

    it('auto-dismisses and shows a close button when there is no retry', () => {
      showDepositFailedToast();

      expect(shownToast().hasNoTimeout).toBe(false);
      expect(shownToast().showCloseButton).toBe(true);
    });
  });

  describe('showDepositUnknownToast', () => {
    it('shows a persistent neutral toast with Track and no retry', () => {
      showDepositUnknownToast({ onTrack: jest.fn() });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(shownToast()).toEqual({
        title: 'Deposit not confirmed yet',
        description: 'Track it before you add more funds',
        startAccessory: expect.anything(),
        hasNoTimeout: true,
        actionButtonLabel: 'Track',
        actionButtonOnPress: expect.any(Function),
      });
      expect(announceSpy).toHaveBeenCalledWith(
        'Deposit not confirmed yet. Track it before you add more funds',
      );
    });

    it('dismisses the toast and calls onTrack when Track is pressed', () => {
      const onTrack = jest.fn();
      showDepositUnknownToast({ onTrack });

      pressAction();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onTrack).toHaveBeenCalledTimes(1);
    });
  });
});
