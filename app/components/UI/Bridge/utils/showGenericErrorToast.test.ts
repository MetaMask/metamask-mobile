import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { showGenericErrorToast } from './showGenericErrorToast';

describe('showGenericErrorToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows a localized error toast', () => {
    showGenericErrorToast();

    expect(toast).toHaveBeenCalledWith({
      severity: ToastSeverity.Danger,
      title: strings('bridge.generic_error_toast_title'),
      description: strings('bridge.generic_error_toast_body'),
      showCloseButton: false,
    });
  });
});
