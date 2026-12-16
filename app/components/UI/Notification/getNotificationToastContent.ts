import { ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';

export type NotificationToastStatus =
  | 'pending'
  | 'pending_deposit'
  | 'pending_withdrawal'
  | 'speedup'
  | 'success'
  | 'success_deposit'
  | 'success_withdrawal'
  | 'received'
  | 'received_payment'
  | 'eth_received'
  | 'cancelled'
  | 'error'
  | 'import_success'
  | 'simple_notification'
  | 'simple_notification_rejected';

export interface NotificationToastData {
  description?: string | null;
  title?: string | null;
  nonce?: string | number;
  amount?: string | number | object | null;
  assetType?: string;
  type?: string | null;
}

export interface NotificationToastContent {
  title?: string;
  description: string;
  severity?: ToastSeverity;
  isPending: boolean;
}

const PENDING_STATUSES: (NotificationToastStatus | undefined)[] = [
  'pending',
  'pending_withdrawal',
  'pending_deposit',
  'speedup',
];

const SUCCESS_STATUSES: (NotificationToastStatus | undefined)[] = [
  'success_deposit',
  'success_withdrawal',
  'success',
  'received',
  'received_payment',
  'eth_received',
  'import_success',
  'simple_notification',
];

const DANGER_STATUSES: (NotificationToastStatus | undefined)[] = [
  'cancelled',
  'error',
  'simple_notification_rejected',
];

const getSeverity = (
  status?: NotificationToastStatus,
): ToastSeverity | undefined => {
  if (SUCCESS_STATUSES.includes(status)) {
    return ToastSeverity.Success;
  }
  if (DANGER_STATUSES.includes(status)) {
    return ToastSeverity.Danger;
  }
  return undefined;
};

const parseNonce = (nonce?: string | number): number | undefined => {
  const parsed =
    nonce !== undefined && nonce !== null
      ? Number.parseInt(String(nonce), 10)
      : Number.NaN;
  return Number.isNaN(parsed) ? undefined : parsed;
};

const getTitle = (
  status: NotificationToastStatus | undefined,
  { nonce, amount, assetType }: NotificationToastData,
): string | undefined => {
  switch (status) {
    case 'pending':
      return strings('notifications.pending_title');
    case 'pending_deposit':
      return strings('notifications.pending_deposit_title');
    case 'pending_withdrawal':
      return strings('notifications.pending_withdrawal_title');
    case 'success': {
      const parsed = parseNonce(nonce);
      if (parsed !== undefined) {
        return strings('notifications.success_title', { nonce: parsed });
      }
      return strings('notifications.success_title', { nonce: '' })
        .replace(' # ', ' ')
        .trim();
    }
    case 'success_deposit':
      return strings('notifications.success_deposit_title');
    case 'success_withdrawal':
      return strings('notifications.success_withdrawal_title');
    case 'received':
      return strings('notifications.received_title', { amount, assetType });
    case 'speedup': {
      const parsed = parseNonce(nonce);
      if (parsed !== undefined) {
        return strings('notifications.speedup_title', { nonce: parsed });
      }
      return strings('notifications.speedup_title', { nonce: '' })
        .replace(' #', '')
        .trim();
    }
    case 'received_payment':
      return strings('notifications.received_payment_title');
    case 'cancelled':
      return strings('notifications.cancelled_title');
    case 'error':
      return strings('notifications.error_title');
    default:
      return undefined;
  }
};

const getDescription = (
  status: NotificationToastStatus | undefined,
  { amount = null, type = null }: NotificationToastData,
): string => {
  if (amount && typeof amount !== 'object' && type) {
    return strings(`notifications.${type}_${status}_message`, { amount });
  }
  return strings(`notifications.${status}_message`);
};

/**
 * Resolves the copy and severity shown by the design system `Toast` for a
 * notification in the legacy queue. An explicit `title` or `description` wins;
 * otherwise both are derived from the notification status.
 */
export const getNotificationToastContent = (
  status: NotificationToastStatus | undefined,
  data: NotificationToastData = {},
): NotificationToastContent => {
  const { description = null, title = null } = data;
  const resolvedDescription = description ?? getDescription(status, data);

  return {
    title: title?.length ? title : getTitle(status, data),
    description: resolvedDescription,
    severity: getSeverity(status),
    isPending: PENDING_STATUSES.includes(status),
  };
};
