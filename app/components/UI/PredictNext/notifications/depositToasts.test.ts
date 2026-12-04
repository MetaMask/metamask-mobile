import { AccessibilityInfo } from 'react-native';
import { IconColor } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { ButtonVariants } from '../../../../component-library/components/Buttons/Button';
import { IconName } from '../../../../component-library/components/Icons/Icon';
import { ToastVariants } from '../../../../component-library/components/Toast';
import type { ToastOptions } from '../../../../component-library/components/Toast/Toast.types';
import { mockTheme } from '../../../../util/theme';
import {
  showDepositCompletedToast,
  showDepositFailedToast,
  showDepositPendingToast,
  showDepositUnknownToast,
} from './depositToasts';

interface MockHost {
  showToast: jest.Mock;
  closeToast: jest.Mock;
}

const createHost = (): MockHost => ({
  showToast: jest.fn(),
  closeToast: jest.fn(),
});

const shownToast = (host: MockHost): ToastOptions =>
  host.showToast.mock.calls[0][0];

const pressCloseButton = (options: ToastOptions): void => {
  options.closeButtonOptions?.onPress?.();
};

const closeButtonMatcher = expect.objectContaining({
  label: strings('navigation.close'),
  variant: ButtonVariants.Link,
});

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
    it('shows the adding funds title without a time estimate', () => {
      const host = createHost();

      showDepositPendingToast({ host, onTrack: jest.fn() });

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(host)).toEqual(
        expect.objectContaining({
          variant: ToastVariants.Icon,
          iconName: IconName.Loading,
          hasNoTimeout: false,
          labelOptions: [
            { label: 'Adding funds', isBold: true },
            { label: '\n', isBold: false },
            { label: 'Your funds are on their way', isBold: false },
          ],
          closeButtonOptions: expect.objectContaining({
            label: 'Track',
            variant: ButtonVariants.Link,
          }),
        }),
      );
    });

    it('closes the toast and calls onTrack when Track is pressed', () => {
      const host = createHost();
      const onTrack = jest.fn();
      showDepositPendingToast({ host, onTrack });

      pressCloseButton(shownToast(host));

      expect(host.closeToast).toHaveBeenCalledTimes(1);
      expect(onTrack).toHaveBeenCalledTimes(1);
    });

    it('announces the status to screen readers', () => {
      showDepositPendingToast({ host: createHost(), onTrack: jest.fn() });

      expect(announceSpy).toHaveBeenCalledWith(
        'Adding funds. Your funds are on their way',
      );
    });
  });

  describe('showDepositCompletedToast', () => {
    it('shows the ready to trade title with the credited amount', () => {
      const host = createHost();

      showDepositCompletedToast({
        host,
        amount: '25.50',
        iconColor: mockTheme.colors.success.default,
      });

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(host)).toEqual({
        variant: ToastVariants.Icon,
        iconName: IconName.Confirmation,
        iconColor: mockTheme.colors.success.default,
        hasNoTimeout: false,
        labelOptions: [
          { label: 'Ready to trade', isBold: true },
          { label: '\n', isBold: false },
          { label: '$25.50 added to your balance', isBold: false },
        ],
      });
      expect(announceSpy).toHaveBeenCalledWith(
        'Ready to trade. $25.50 added to your balance',
      );
    });

    it.each(['0', '0.00', 'not-a-number', ''])(
      'shows the account ready description without an amount for amount "%s"',
      (amount) => {
        const host = createHost();

        showDepositCompletedToast({
          host,
          amount,
          iconColor: mockTheme.colors.success.default,
        });

        expect(shownToast(host).labelOptions).toEqual([
          { label: 'Ready to trade', isBold: true },
          { label: '\n', isBold: false },
          { label: 'Your account is ready', isBold: false },
        ]);
      },
    );
  });

  describe('showDepositFailedToast', () => {
    it('shows a persistent error toast with Try again and Close when onRetry is given', () => {
      const host = createHost();

      showDepositFailedToast({ host, onRetry: jest.fn() });

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(host)).toEqual({
        variant: ToastVariants.Icon,
        iconName: IconName.Danger,
        iconColor: IconColor.ErrorDefault,
        hasNoTimeout: true,
        labelOptions: [
          { label: 'Something went wrong', isBold: true },
          { label: '\n', isBold: false },
          { label: "Your account wasn't funded", isBold: false },
        ],
        linkButtonOptions: {
          label: 'Try again',
          onPress: expect.any(Function),
        },
        closeButtonOptions: closeButtonMatcher,
      });
      expect(announceSpy).toHaveBeenCalledWith(
        "Something went wrong. Your account wasn't funded",
      );
    });

    it('closes the toast and calls onRetry when Try again is pressed', () => {
      const host = createHost();
      const onRetry = jest.fn();
      showDepositFailedToast({ host, onRetry });

      shownToast(host).linkButtonOptions?.onPress();

      expect(host.closeToast).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('shows no Try again button when onRetry is omitted', () => {
      const host = createHost();

      showDepositFailedToast({ host });

      expect(shownToast(host).linkButtonOptions).toBeUndefined();
      expect(shownToast(host).closeButtonOptions).toEqual(closeButtonMatcher);
    });

    it('closes the toast when Close is pressed', () => {
      const host = createHost();
      showDepositFailedToast({ host });

      pressCloseButton(shownToast(host));

      expect(host.closeToast).toHaveBeenCalledTimes(1);
    });
  });

  describe('showDepositUnknownToast', () => {
    it('shows a persistent neutral toast with Track and Close and no retry', () => {
      const host = createHost();

      showDepositUnknownToast({ host, onTrack: jest.fn() });

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(host)).toEqual({
        variant: ToastVariants.Icon,
        iconName: IconName.Info,
        hasNoTimeout: true,
        labelOptions: [
          { label: 'Deposit not confirmed yet', isBold: true },
          { label: '\n', isBold: false },
          { label: 'Track it before you add more funds', isBold: false },
        ],
        linkButtonOptions: { label: 'Track', onPress: expect.any(Function) },
        closeButtonOptions: closeButtonMatcher,
      });
      expect(announceSpy).toHaveBeenCalledWith(
        'Deposit not confirmed yet. Track it before you add more funds',
      );
    });

    it('closes the toast and calls onTrack when Track is pressed', () => {
      const host = createHost();
      const onTrack = jest.fn();
      showDepositUnknownToast({ host, onTrack });

      shownToast(host).linkButtonOptions?.onPress();

      expect(host.closeToast).toHaveBeenCalledTimes(1);
      expect(onTrack).toHaveBeenCalledTimes(1);
    });

    it('closes the toast when Close is pressed', () => {
      const host = createHost();
      showDepositUnknownToast({ host, onTrack: jest.fn() });

      pressCloseButton(shownToast(host));

      expect(host.closeToast).toHaveBeenCalledTimes(1);
    });
  });
});
