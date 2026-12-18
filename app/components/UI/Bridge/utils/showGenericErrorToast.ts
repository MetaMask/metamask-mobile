import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';

export function showGenericErrorToast(): void {
  toast({
    severity: ToastSeverity.Danger,
    title: strings('bridge.generic_error_toast_title'),
    description: strings('bridge.generic_error_toast_body'),
    showCloseButton: false,
  });
}
