import { merge } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useTransactionCustomAmountAlerts } from './useTransactionCustomAmountAlerts';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../__mocks__/controllers/other-controllers-mock';
import {
  AlertsContextParams,
  useAlerts,
} from '../../context/alert-system-context';
import { AlertKeys } from '../../constants/alerts';
import { usePendingAmountAlerts } from '../alerts/usePendingAmountAlerts';
import { Alert } from '../../types/alerts';

jest.mock('../../context/alert-system-context');
jest.mock('../alerts/usePendingAmountAlerts');

const TITLE_MOCK = 'Test Title';
const MESSAGE_MOCK = 'Test Message';

const ALERT_MOCK = {
  key: AlertKeys.SignedOrSubmitted,
  title: TITLE_MOCK,
  message: MESSAGE_MOCK,
  isBlocking: true,
} as Alert;

function runHook({
  isInputChanged = false,
  isKeyboardVisible = false,
  pendingFiatAmount = '0',
}: {
  isInputChanged?: boolean;
  isKeyboardVisible?: boolean;
  pendingFiatAmount?: string;
} = {}) {
  return renderHookWithProvider(
    () =>
      useTransactionCustomAmountAlerts({
        isInputChanged,
        isKeyboardVisible,
        pendingFiatAmount,
      }),
    {
      state: merge(
        {},
        simpleSendTransactionControllerMock,
        transactionApprovalControllerMock,
        otherControllersMock,
      ),
    },
  );
}

describe('useTransactionCustomAmountAlerts', () => {
  const useAlertsMock = jest.mocked(useAlerts);
  const usePendingAmountAlertsMock = jest.mocked(usePendingAmountAlerts);

  beforeEach(() => {
    jest.resetAllMocks();

    useAlertsMock.mockReturnValue({
      alerts: [{}],
    } as AlertsContextParams);

    usePendingAmountAlertsMock.mockReturnValue([]);
  });

  it('returns the message as the alert message when present', () => {
    useAlertsMock.mockReturnValue({
      alerts: [ALERT_MOCK],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertMessage).toBe(MESSAGE_MOCK);
  });

  it('falls back to the title as the alert message when no message', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          message: undefined,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertMessage).toBe(TITLE_MOCK);
  });

  it('returns content from the first alert', () => {
    const content = {
      type: 'View',
      props: {},
    } as unknown as import('react').ReactElement;
    useAlertsMock.mockReturnValue({
      alerts: [{ ...ALERT_MOCK, content }],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertContent).toBe(content);
  });

  it('returns no alert message if no message or title', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          title: undefined,
          message: undefined,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertMessage).toBeUndefined();
  });

  it('returns pending alert', () => {
    const PENDING_ALERT_MOCK = {
      ...ALERT_MOCK,
      key: AlertKeys.SignedOrSubmitted,
    };

    usePendingAmountAlertsMock.mockReturnValue([PENDING_ALERT_MOCK]);

    const { result } = runHook();

    expect(result.current.alertMessage).toBe(PENDING_ALERT_MOCK.message);
  });

  it('does not return alert if on change alert and input not changed', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          key: AlertKeys.PerpsDepositMinimum,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertMessage).toBeUndefined();
  });

  it('does not return alert if keyboard visible and not keyboard alert', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          key: AlertKeys.NoPayTokenQuotes,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook({ isKeyboardVisible: true });

    expect(result.current.alertMessage).toBeUndefined();
  });

  it('does not return non-blocking alerts', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          isBlocking: false,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook();

    expect(result.current.alertMessage).toBeUndefined();
  });

  it('does not return alert if keyboard visible and pending alert', () => {
    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          key: AlertKeys.InsufficientPayTokenBalance,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook({
      isInputChanged: true,
      isKeyboardVisible: true,
    });

    expect(result.current.alertMessage).toBeUndefined();
  });

  it('does not duplicate an alert present in both the pending and confirmation lists', () => {
    const PENDING_MESSAGE = 'Max deposit: $100,000';
    const CONFIRMATION_MESSAGE = 'Stale confirmation copy';

    usePendingAmountAlertsMock.mockReturnValue([
      {
        ...ALERT_MOCK,
        key: AlertKeys.DepositLimit,
        message: PENDING_MESSAGE,
      },
    ]);

    useAlertsMock.mockReturnValue({
      alerts: [
        {
          ...ALERT_MOCK,
          key: AlertKeys.DepositLimit,
          message: CONFIRMATION_MESSAGE,
        },
      ],
    } as AlertsContextParams);

    const { result } = runHook({ isInputChanged: true });

    // The pending copy wins, and the confirmation duplicate is dropped.
    expect(result.current.alertMessage).toBe(PENDING_MESSAGE);
  });

  it('returns the deposit limit alert while the keyboard is visible', () => {
    usePendingAmountAlertsMock.mockReturnValue([
      {
        ...ALERT_MOCK,
        key: AlertKeys.DepositLimit,
        message: 'Max deposit: $100,000',
      },
    ]);

    useAlertsMock.mockReturnValue({
      alerts: [],
    } as unknown as AlertsContextParams);

    const { result } = runHook({
      isInputChanged: true,
      isKeyboardVisible: true,
    });

    expect(result.current.alertMessage).toBe('Max deposit: $100,000');
  });

  it.each([
    AlertKeys.MMPayHardwareAccount,
    AlertKeys.PredictDepositAccountUnsupported,
  ])(
    'shows the %s account alert over the keypad before any amount alert',
    (key) => {
      usePendingAmountAlertsMock.mockReturnValue([
        {
          ...ALERT_MOCK,
          key: AlertKeys.FiatBuyAmountLimit,
          message: 'Minimum deposit is $1.00',
        },
      ]);
      useAlertsMock.mockReturnValue({
        alerts: [{ ...ALERT_MOCK, key, message: 'Switch accounts' }],
      } as AlertsContextParams);

      const { result } = runHook({
        isInputChanged: true,
        isKeyboardVisible: true,
      });

      expect(result.current.alertMessage).toBe('Switch accounts');
    },
  );
});
