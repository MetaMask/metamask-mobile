import { toast, ToastSeverity } from '@metamask/design-system-react-native';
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
} from './depositToasts';

const shownToast = (showToast: jest.Mock): ToastOptions =>
  showToast.mock.calls[0][0];

describe('depositToasts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('showDepositPendingToast', () => {
    it('shows the adding funds title and the one minute estimate', () => {
      const showToast = jest.fn();

      showDepositPendingToast({ showToast, onTrack: jest.fn() });

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(showToast)).toEqual(
        expect.objectContaining({
          variant: ToastVariants.Icon,
          iconName: IconName.Loading,
          hasNoTimeout: false,
          labelOptions: [
            { label: strings('predict.deposit.adding_funds'), isBold: true },
            { label: '\n', isBold: false },
            {
              label: strings('predict.deposit.available_in_minutes', {
                minutes: 1,
              }),
              isBold: false,
            },
          ],
        }),
      );
    });

    it('shows a Track link button', () => {
      const showToast = jest.fn();

      showDepositPendingToast({ showToast, onTrack: jest.fn() });

      expect(shownToast(showToast)).toEqual(
        expect.objectContaining({
          closeButtonOptions: expect.objectContaining({
            label: strings('predict.deposit.track'),
            variant: ButtonVariants.Link,
          }),
        }),
      );
    });

    it('calls onTrack when the Track button is pressed', () => {
      const showToast = jest.fn();
      const onTrack = jest.fn();
      showDepositPendingToast({ showToast, onTrack });
      const options = shownToast(showToast);

      if (options.variant !== ToastVariants.Icon) {
        throw new Error('Expected an icon toast');
      }
      options.closeButtonOptions?.onPress?.();

      expect(onTrack).toHaveBeenCalledTimes(1);
    });
  });

  describe('showDepositCompletedToast', () => {
    it('shows the ready to trade title with the credited amount', () => {
      const showToast = jest.fn();

      showDepositCompletedToast({
        showToast,
        amount: '25.50',
        iconColor: mockTheme.colors.success.default,
      });

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(showToast)).toEqual({
        variant: ToastVariants.Icon,
        iconName: IconName.Confirmation,
        iconColor: mockTheme.colors.success.default,
        hasNoTimeout: false,
        labelOptions: [
          { label: strings('predict.deposit.ready_to_trade'), isBold: true },
          { label: '\n', isBold: false },
          {
            label: strings('predict.deposit.account_ready_description', {
              amount: '$25.50',
            }),
            isBold: false,
          },
        ],
      });
    });

    it.each(['0', '0.00', 'not-a-number', ''])(
      'shows the account ready description without an amount for amount "%s"',
      (amount) => {
        const showToast = jest.fn();

        showDepositCompletedToast({
          showToast,
          amount,
          iconColor: mockTheme.colors.success.default,
        });

        expect(shownToast(showToast)).toEqual(
          expect.objectContaining({
            labelOptions: [
              {
                label: strings('predict.deposit.ready_to_trade'),
                isBold: true,
              },
              { label: '\n', isBold: false },
              {
                label: strings('predict.deposit.account_ready'),
                isBold: false,
              },
            ],
          }),
        );
      },
    );
  });

  describe('showDepositFailedToast', () => {
    it('shows the danger toast with a Try again button when onRetry is given', () => {
      showDepositFailedToast(jest.fn());

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({
        title: strings('predict.deposit.error_title'),
        description: strings('predict.deposit.error_description'),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
        actionButtonLabel: strings('predict.deposit.try_again'),
        actionButtonOnPress: expect.any(Function),
      });
    });

    it('calls onRetry when the Try again button is pressed', () => {
      const onRetry = jest.fn();
      showDepositFailedToast(onRetry);
      const { actionButtonOnPress } = jest.mocked(toast).mock.calls[0][0];

      actionButtonOnPress?.({} as never);

      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('shows the danger toast without a Try again button when onRetry is omitted', () => {
      showDepositFailedToast();

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({
        title: strings('predict.deposit.error_title'),
        description: strings('predict.deposit.error_description'),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });
  });
});
