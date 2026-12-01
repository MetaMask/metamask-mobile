import { ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import {
  getNotificationToastContent,
  type NotificationToastStatus,
} from './getNotificationToastContent';

describe('getNotificationToastContent', () => {
  it.each<[NotificationToastStatus, string]>([
    ['pending', strings('notifications.pending_title')],
    ['pending_deposit', strings('notifications.pending_deposit_title')],
    ['pending_withdrawal', strings('notifications.pending_withdrawal_title')],
    ['success_deposit', strings('notifications.success_deposit_title')],
    ['success_withdrawal', strings('notifications.success_withdrawal_title')],
    ['received_payment', strings('notifications.received_payment_title')],
    ['cancelled', strings('notifications.cancelled_title')],
    ['error', strings('notifications.error_title')],
  ])('derives the %s title from the status', (status, expectedTitle) => {
    expect(getNotificationToastContent(status).title).toBe(expectedTitle);
  });

  it.each<NotificationToastStatus>([
    'eth_received',
    'import_success',
    'simple_notification',
    'simple_notification_rejected',
  ])('has no derived title for %s', (status) => {
    expect(getNotificationToastContent(status).title).toBeUndefined();
  });

  it('prefers the provided title and description over derived ones', () => {
    const { title, description } = getNotificationToastContent('success', {
      title: 'Custom title',
      description: 'Custom description',
    });

    expect(title).toBe('Custom title');
    expect(description).toBe('Custom description');
  });

  it('keeps an explicitly empty description', () => {
    const { description } = getNotificationToastContent('success', {
      description: '',
    });

    expect(description).toBe('');
  });

  it.each([
    ['numeric', 721],
    ['string', '721'],
  ])('includes a %s nonce in the success title', (_, nonce) => {
    const { title } = getNotificationToastContent('success', { nonce });

    expect(title).toBe(strings('notifications.success_title', { nonce: 721 }));
  });

  it.each([
    ['success', 'not-a-number'],
    ['speedup', undefined],
  ] as const)(
    'drops the nonce placeholder from the %s title when the nonce is invalid',
    (status, nonce) => {
      const { title } = getNotificationToastContent(status, { nonce });

      expect(title).not.toContain('#');
      expect(title).not.toContain('{{');
    },
  );

  it('includes the nonce in the speedup title', () => {
    const { title } = getNotificationToastContent('speedup', { nonce: 12 });

    expect(title).toBe(strings('notifications.speedup_title', { nonce: 12 }));
  });

  it('interpolates the amount and asset type in the received title', () => {
    const { title } = getNotificationToastContent('received', {
      amount: '1.5',
      assetType: 'ETH',
    });

    expect(title).toBe(
      strings('notifications.received_title', {
        amount: '1.5',
        assetType: 'ETH',
      }),
    );
  });

  it.each([
    ['the status', 'pending', {}, 'notifications.pending_message'],
    [
      'the type and amount',
      'received',
      { amount: '2', type: 'erc20' },
      'notifications.erc20_received_message',
    ],
    [
      'the status when the amount is an object',
      'received',
      { amount: {}, type: 'erc20' },
      'notifications.received_message',
    ],
  ] as const)('derives the description from %s', (_, status, data, key) => {
    const { description } = getNotificationToastContent(status, data);

    expect(description).toBe(strings(key, { amount: '2' }));
  });

  it.each<[NotificationToastStatus, ToastSeverity | undefined, boolean]>([
    ['success', ToastSeverity.Success, false],
    ['received', ToastSeverity.Success, false],
    ['import_success', ToastSeverity.Success, false],
    ['simple_notification', ToastSeverity.Success, false],
    ['cancelled', ToastSeverity.Danger, false],
    ['error', ToastSeverity.Danger, false],
    ['simple_notification_rejected', ToastSeverity.Danger, false],
    ['pending', undefined, true],
    ['pending_deposit', undefined, true],
    ['pending_withdrawal', undefined, true],
    ['speedup', undefined, true],
  ])('maps %s to severity %s (pending: %s)', (status, severity, isPending) => {
    expect(getNotificationToastContent(status)).toMatchObject({
      severity,
      isPending,
    });
  });
});
