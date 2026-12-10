import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';

export function showRecurringOrderCreatedToast(): void {
  toast({
    severity: ToastSeverity.Success,
    title: strings('bridge.recurring.order_created_toast_title'),
    description: strings('bridge.recurring.order_created_toast_body'),
    showCloseButton: false,
  });
}

export function showRecurringOrderCanceledToast(): void {
  toast({
    severity: ToastSeverity.Danger,
    title: strings('bridge.recurring.order_canceled_toast_title'),
    showCloseButton: false,
  });
}
