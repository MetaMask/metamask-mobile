import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  showRecurringOrderCanceledToast,
  showRecurringOrderCreatedToast,
} from './RecurringConfirmOrderSheet.utils';

describe('showRecurringOrderCreatedToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows a success toast with localized order created copy', () => {
    showRecurringOrderCreatedToast();

    expect(toast).toHaveBeenCalledWith({
      severity: ToastSeverity.Success,
      title: strings('bridge.recurring.order_created_toast_title'),
      description: strings('bridge.recurring.order_created_toast_body'),
      showCloseButton: false,
    });
  });
});

describe('showRecurringOrderCanceledToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows a danger toast with localized order canceled copy', () => {
    showRecurringOrderCanceledToast();

    expect(toast).toHaveBeenCalledWith({
      severity: ToastSeverity.Danger,
      title: strings('bridge.recurring.order_canceled_toast_title'),
      showCloseButton: false,
    });
  });
});
