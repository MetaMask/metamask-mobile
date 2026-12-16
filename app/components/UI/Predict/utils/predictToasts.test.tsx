import React from 'react';
import { render } from '@testing-library/react-native';
import {
  BannerBaseActionButtonLayout,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import {
  PREDICT_INFO_TOAST_ACCESSORY,
  PREDICT_PENDING_TOAST_ACCESSORY,
  buildPredictInlineToastAction,
  showErrorToast,
  showPendingToast,
  showSuccessToast,
} from './predictToasts';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));

const mockToast = jest.mocked(toast);

describe('predictToasts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('PREDICT_PENDING_TOAST_ACCESSORY', () => {
    it('renders without crashing', () => {
      const { toJSON } = render(PREDICT_PENDING_TOAST_ACCESSORY);

      expect(toJSON()).not.toBeNull();
    });
  });

  describe('PREDICT_INFO_TOAST_ACCESSORY', () => {
    it('renders without crashing', () => {
      const { toJSON } = render(<>{PREDICT_INFO_TOAST_ACCESSORY}</>);

      expect(toJSON()).not.toBeNull();
    });
  });

  describe('buildPredictInlineToastAction', () => {
    it('returns an end-aligned action without a close button', () => {
      const onPress = jest.fn();

      const result = buildPredictInlineToastAction('View', onPress);

      expect(result).toEqual({
        actionButtonLabel: 'View',
        actionButtonOnPress: onPress,
        actionButtonLayout: BannerBaseActionButtonLayout.End,
        showCloseButton: false,
      });
    });
  });

  describe('showPendingToast', () => {
    it('shows an auto-dismissing toast with the pending accessory and no action', () => {
      showPendingToast({ title: 'Pending', description: 'Working on it' });

      expect(mockToast).toHaveBeenCalledWith({
        title: 'Pending',
        description: 'Working on it',
        startAccessory: PREDICT_PENDING_TOAST_ACCESSORY,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });

    it('adds an inline action when trackLabel and onTrack are provided', () => {
      const onTrack = jest.fn();

      showPendingToast({ title: 'Pending', trackLabel: 'Track', onTrack });

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          actionButtonLabel: 'Track',
          actionButtonOnPress: onTrack,
          actionButtonLayout: BannerBaseActionButtonLayout.End,
          showCloseButton: false,
        }),
      );
    });
  });

  describe('showSuccessToast', () => {
    it('defaults to Success severity without a close button', () => {
      showSuccessToast({ title: 'Done', description: 'All good' });

      expect(mockToast).toHaveBeenCalledWith({
        title: 'Done',
        description: 'All good',
        severity: ToastSeverity.Success,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });

    it('allows the description to be omitted', () => {
      showSuccessToast({ title: 'Done' });

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Done',
          description: undefined,
          severity: ToastSeverity.Success,
        }),
      );
    });

    it('uses the severity override when provided', () => {
      showSuccessToast({ title: 'Heads up', severity: ToastSeverity.Warning });

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Heads up',
          severity: ToastSeverity.Warning,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
      );
    });
  });

  describe('showErrorToast', () => {
    it('shows a Danger toast without an action by default', () => {
      showErrorToast({ title: 'Failed', description: 'Try later' });

      expect(mockToast).toHaveBeenCalledWith({
        title: 'Failed',
        description: 'Try later',
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });

    it('adds a retry action when retryLabel and onRetry are provided', () => {
      const onRetry = jest.fn();

      showErrorToast({ title: 'Failed', retryLabel: 'Retry', onRetry });

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          actionButtonLabel: 'Retry',
          actionButtonOnPress: onRetry,
        }),
      );
    });
  });
});
