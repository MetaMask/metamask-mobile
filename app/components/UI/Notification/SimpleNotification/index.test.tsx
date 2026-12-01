import React from 'react';
import { render } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import SimpleNotification from './index';

const mockToast = jest.mocked(toast);

const renderSimpleNotification = (
  currentNotification: Record<string, unknown>,
  {
    onDismissComplete = jest.fn(),
  }: {
    onDismissComplete?: () => void;
  } = {},
) =>
  render(
    <SimpleNotification
      currentNotification={currentNotification}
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

  it('advances the queue without dismissing the toast itself', () => {
    const onDismissComplete = jest.fn();
    renderSimpleNotification(
      { id: 'n1', status: 'simple_notification', title: 'Title' },
      { onDismissComplete },
    );

    jest.advanceTimersByTime(10_000);

    expect(onDismissComplete).toHaveBeenCalledTimes(1);
    expect(toast.dismiss).not.toHaveBeenCalled();
  });
});
