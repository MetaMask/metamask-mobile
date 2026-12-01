import React from 'react';
import { render } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import SimpleNotification from './index';

const mockToast = jest.mocked(toast);

const renderSimpleNotification = (
  currentNotification: Record<string, unknown>,
  {
    dismissDuration,
    onDismissComplete = jest.fn(),
  }: {
    dismissDuration?: number;
    onDismissComplete?: () => void;
  } = {},
) =>
  render(
    <SimpleNotification
      currentNotification={currentNotification}
      dismissDuration={dismissDuration}
      onDismissComplete={onDismissComplete}
    />,
  );

describe('SimpleNotification', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the notification title and description in a toast', () => {
    renderSimpleNotification({
      id: 'n1',
      status: 'simple_notification',
      title: 'Title',
      description: 'Description',
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Title',
        description: 'Description',
        severity: ToastSeverity.Success,
      }),
    );
  });

  it('shows the danger severity for a rejected notification', () => {
    renderSimpleNotification({
      id: 'n1',
      status: 'simple_notification_rejected',
      title: 'Title',
      description: 'Description',
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ severity: ToastSeverity.Danger }),
    );
  });

  it('renders nothing itself', () => {
    const { toJSON } = renderSimpleNotification({
      id: 'n1',
      status: 'simple_notification',
      title: 'Title',
    });

    expect(toJSON()).toBeNull();
  });

  it('completes the dismissal after the requested duration', () => {
    const onDismissComplete = jest.fn();
    renderSimpleNotification(
      { id: 'n1', status: 'simple_notification', title: 'Title' },
      { dismissDuration: 1000, onDismissComplete },
    );

    jest.advanceTimersByTime(2000);

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(onDismissComplete).toHaveBeenCalledTimes(1);
  });
});
