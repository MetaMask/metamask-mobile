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
    const { title } = getNotificationToastContent(status);

    expect(title).toBe(expectedTitle);
  });

  it.each<NotificationToastStatus>([
    'eth_received',
    'import_success',
    'simple_notification',
    'simple_notification_rejected',
  ])('has no derived title for %s', (status) => {
    const { title } = getNotificationToastContent(status);

    expect(title).toBeUndefined();
  });

  it('prefers the provided title over the derived one', () => {
    const { title } = getNotificationToastContent('success', {
      title: 'Custom title',
    });

    expect(title).toBe('Custom title');
  });

  it.each([
    [
      'a numeric nonce',
      721,
      strings('notifications.success_title', { nonce: 721 }),
    ],
    [
      'a string nonce',
      '721',
      strings('notifications.success_title', { nonce: 721 }),
    ],
  ])('includes the nonce in the success title for %s', (_, nonce, expected) => {
    const { title } = getNotificationToastContent('success', { nonce });

    expect(title).toBe(expected);
  });

  it('drops the nonce placeholder from the success title when the nonce is invalid', () => {
    const { title } = getNotificationToastContent('success', {
      nonce: 'not-a-number',
    });

    expect(title).not.toContain('#');
    expect(title).not.toContain('{{');
  });

  it('includes the nonce in the speedup title', () => {
    const { title } = getNotificationToastContent('speedup', { nonce: 12 });

    expect(title).toBe(strings('notifications.speedup_title', { nonce: 12 }));
  });

  it('drops the nonce placeholder from the speedup title when the nonce is missing', () => {
    const { title } = getNotificationToastContent('speedup');

    expect(title).not.toContain('#');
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

  it('prefers the provided description over the derived one', () => {
    const { description } = getNotificationToastContent('success', {
      description: 'Custom description',
    });

    expect(description).toBe('Custom description');
  });

  it('keeps an explicitly empty description', () => {
    const { description } = getNotificationToastContent('success', {
      description: '',
    });

    expect(description).toBe('');
  });

  it('derives the description from the status', () => {
    const { description } = getNotificationToastContent('pending');

    expect(description).toBe(strings('notifications.pending_message'));
  });

  it('derives the description from the type and amount when both are present', () => {
    const { description } = getNotificationToastContent('received', {
      amount: '2',
      type: 'erc20',
    });

    expect(description).toBe(
      strings('notifications.erc20_received_message', { amount: '2' }),
    );
  });

  it('ignores an object amount when deriving the description', () => {
    const { description } = getNotificationToastContent('received', {
      amount: {},
      type: 'erc20',
    });

    expect(description).toBe(strings('notifications.received_message'));
  });

  it.each<NotificationToastStatus>([
    'success',
    'success_deposit',
    'success_withdrawal',
    'received',
    'received_payment',
    'eth_received',
    'import_success',
    'simple_notification',
  ])('uses the success severity for %s', (status) => {
    expect(getNotificationToastContent(status).severity).toBe(
      ToastSeverity.Success,
    );
  });

  it.each<NotificationToastStatus>([
    'cancelled',
    'error',
    'simple_notification_rejected',
  ])('uses the danger severity for %s', (status) => {
    expect(getNotificationToastContent(status).severity).toBe(
      ToastSeverity.Danger,
    );
  });

  it.each<NotificationToastStatus>([
    'pending',
    'pending_deposit',
    'pending_withdrawal',
    'speedup',
  ])('marks %s as pending without a severity', (status) => {
    const content = getNotificationToastContent(status);

    expect(content.isPending).toBe(true);
    expect(content.severity).toBeUndefined();
  });

  it('does not mark completed statuses as pending', () => {
    expect(getNotificationToastContent('success').isPending).toBe(false);
  });
});
