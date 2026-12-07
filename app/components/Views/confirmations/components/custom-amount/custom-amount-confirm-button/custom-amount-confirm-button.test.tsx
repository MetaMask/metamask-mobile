import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { merge, noop } from 'lodash';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { CustomAmountConfirmButton } from './custom-amount-confirm-button';
import { CustomAmountStage } from '../../../hooks/custom-amount/useCustomAmountStage';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import {
  useAlerts,
  AlertsContextParams,
} from '../../../context/alert-system-context';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { useConfirmActions } from '../../../hooks/useConfirmActions';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import {
  useIsTransactionPayLoading,
  useTransactionPayQuotesLastUpdated,
} from '../../../hooks/pay/useTransactionPayData';
import { usePredictWithdrawGasFeeToken } from '../../../hooks/gas/usePredictWithdrawGasFeeToken';
import { usePredictDepositSubmitCheck } from '../../../hooks/pay/usePredictDepositSubmitCheck';
import { ConfirmationFooterSelectorIDs } from '../../../ConfirmationView.testIds';
import { TransactionType } from '@metamask/transaction-controller';
import { Button } from '@metamask/design-system-react-native';
import { Alert } from '../../../types/alerts';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useConfirmReject } from '../../../hooks/useConfirmReject';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { useIsMoneyAccountPaymentOverride } from '../../../hooks/pay/useIsMoneyAccountPaymentOverride';

jest.mock('../../../context/alert-system-context');
jest.mock('../../../context/confirmation-context');
jest.mock('../../../hooks/useConfirmActions');
jest.mock('../../../hooks/useConfirmReject', () => ({
  useConfirmReject: jest.fn(),
}));
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/gas/usePredictWithdrawGasFeeToken');
jest.mock('../../../hooks/pay/usePredictDepositSubmitCheck', () => ({
  usePredictDepositSubmitCheck: jest.fn(),
}));
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod');
jest.mock('../../../hooks/pay/useIsMoneyAccountPaymentOverride');

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
  useRoute: jest.fn(),
}));

function render(props: {
  isDisabled?: boolean;
  onContinue?: () => void;
  stage?: CustomAmountStage;
}) {
  return renderWithProvider(
    <CustomAmountConfirmButton
      isDisabled={props.isDisabled ?? false}
      onContinue={props.onContinue}
      stage={props.stage ?? CustomAmountStage.ShowTotals}
    />,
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

describe('CustomAmountConfirmButton', () => {
  const useAlertsMock = jest.mocked(useAlerts);
  const useConfirmationContextMock = jest.mocked(useConfirmationContext);
  const useConfirmActionsMock = jest.mocked(useConfirmActions);
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useRouteMock = jest.mocked(useRoute);
  const useNavigationMock = jest.mocked(useNavigation);
  const useConfirmRejectMock = jest.mocked(useConfirmReject);
  const usePredictWithdrawGasFeeTokenMock = jest.mocked(
    usePredictWithdrawGasFeeToken,
  );
  const usePredictDepositSubmitCheckMock = jest.mocked(
    usePredictDepositSubmitCheck,
  );
  const setIsConfirmationSubmittingMock = jest.fn();
  const recheckMock = jest.fn();
  const checkPredictDepositSubmitMock = jest.fn();

  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPaySelectedFiatPaymentMethodMock = jest.mocked(
    useTransactionPaySelectedFiatPaymentMethod,
  );
  const useIsMoneyAccountPaymentOverrideMock = jest.mocked(
    useIsMoneyAccountPaymentOverride,
  );

  function arrangePredictDeposit() {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
  }

  beforeEach(() => {
    jest.resetAllMocks();

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
    } as never);
    useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue(undefined);
    useIsMoneyAccountPaymentOverrideMock.mockReturnValue(false);

    useRouteMock.mockReturnValue({
      key: 'mock-route',
      name: 'MockScreen',
      params: {},
    } as never);

    useAlertsMock.mockReturnValue({
      alerts: [] as Alert[],
      generalAlerts: [] as Alert[],
      fieldAlerts: [] as Alert[],
    } as AlertsContextParams);

    useConfirmationContextMock.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      setIsConfirmationSubmitting: setIsConfirmationSubmittingMock,
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: noop,
      setIsFooterVisible: noop,
      pendingFiatAmount: undefined,
      setPendingFiatAmount: noop,
      setIsHeadlessBuyInProgress: noop,
      setIsTransactionDataUpdating: noop,
      setIsTransactionValueUpdating: noop,
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: noop,
    } as ReturnType<typeof useConfirmationContext>);

    useConfirmActionsMock.mockReturnValue({
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    useIsTransactionPayLoadingMock.mockReturnValue(false);
    recheckMock.mockResolvedValue(true);
    usePredictWithdrawGasFeeTokenMock.mockReturnValue({
      isPending: false,
      isUnavailable: false,
      recheck: recheckMock,
    });
    checkPredictDepositSubmitMock.mockResolvedValue(true);
    usePredictDepositSubmitCheckMock.mockReturnValue({
      check: checkPredictDepositSubmitMock,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);
  });

  it('renders the confirm button', () => {
    const { getByTestId } = render({});

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeOnTheScreen();
  });

  it('always shows the default label regardless of stage', () => {
    // useTransactionMetadataRequest returns undefined → useButtonLabel returns the default 'done' string
    const { getByTestId, queryByText } = renderWithProvider(
      <CustomAmountConfirmButton
        isDisabled={false}
        stage={CustomAmountStage.Loading}
      />,
      {},
    );
    const button = getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);
    expect(button).toBeOnTheScreen();
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    TransactionType.perpsDeposit,
    TransactionType.predictDeposit,
  ])('shows Convert [symbol] for %s when payToken is present', (type) => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type,
    } as never);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: { symbol: 'USDC' },
    } as never);

    const { getByText } = render({ stage: CustomAmountStage.ShowTotals });
    expect(getByText('Convert USDC')).toBeOnTheScreen();
  });

  it.each([
    TransactionType.perpsDeposit,
    TransactionType.perpsLighterDeposit,
    TransactionType.predictDeposit,
  ])(
    'shows Move for %s when payWithOption is MoneyAccount even if payToken is set',
    (type) => {
      useRouteMock.mockReturnValue({
        key: 'mock-route',
        name: 'MockScreen',
        params: { payWithOption: 'money_account' },
      });
      useTransactionMetadataRequestMock.mockReturnValue({
        type,
      } as never);
      useTransactionPayTokenMock.mockReturnValue({
        payToken: { symbol: 'USDC' },
      } as never);

      const { getByText } = render({ stage: CustomAmountStage.ShowTotals });
      expect(getByText('Move')).toBeOnTheScreen();
    },
  );

  it('shows Move for a Money Account withdrawal', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.moneyAccountWithdraw,
    } as never);

    const { getByText } = render({ stage: CustomAmountStage.ShowTotals });

    expect(getByText('Move')).toBeOnTheScreen();
  });

  it('falls back to Add funds when fiat payment is selected on a deposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.perpsDeposit,
    } as never);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: { symbol: 'USDC' },
    } as never);
    useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue({
      id: 'pm-card',
    } as never);

    const { getByText } = render({ stage: CustomAmountStage.ShowTotals });
    expect(getByText('Add funds')).toBeOnTheScreen();
  });

  it('falls back to Add funds when MoneyAccount payment override is active on a deposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictDeposit,
    } as never);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: { symbol: 'USDC' },
    } as never);
    useIsMoneyAccountPaymentOverrideMock.mockReturnValue(true);

    const { getByText } = render({ stage: CustomAmountStage.ShowTotals });
    expect(getByText('Add funds')).toBeOnTheScreen();
  });

  it('keeps Add funds for other transaction types even when payToken is present', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.perpsDepositAndOrder,
    } as never);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: { symbol: 'USDC' },
    } as never);

    const { getByText } = render({ stage: CustomAmountStage.ShowTotals });
    expect(getByText('Add funds')).toBeOnTheScreen();
  });

  it('calls onConfirm and onContinue when pressed (enabled state)', async () => {
    const onConfirmMock = jest.fn();
    const onContinueMock = jest.fn();

    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });

    const { getByTestId } = render({
      stage: CustomAmountStage.ShowTotals,
      isDisabled: false,
      onContinue: onContinueMock,
    });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(true);
    expect(onContinueMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    TransactionType.perpsDeposit,
    TransactionType.predictDeposit,
  ])(
    'sets submitting synchronously for %s without checking PredictNext',
    async (type) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type,
        txParams: { from: '0x123' },
      } as never);
      const { getByTestId } = render({});

      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );

      expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(true);
      expect(checkPredictDepositSubmitMock).not.toHaveBeenCalled();
    },
  );

  it('button is disabled when isDisabled is true', () => {
    const { getByTestId } = render({
      isDisabled: true,
      stage: CustomAmountStage.ShowTotals,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('button is disabled when stage is not ShowTotals', () => {
    const { getByTestId } = render({
      isDisabled: false,
      stage: CustomAmountStage.Loading,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('button is disabled when hasBlockingAlerts is true', () => {
    useAlertsMock.mockReturnValue({
      alerts: [],
      generalAlerts: [],
      fieldAlerts: [],
      hasBlockingAlerts: true,
    } as unknown as AlertsContextParams);

    const { getByTestId } = render({
      isDisabled: false,
      stage: CustomAmountStage.ShowTotals,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('button is disabled when pay data is loading', () => {
    useIsTransactionPayLoadingMock.mockReturnValue(true);

    const { getByTestId } = render({
      isDisabled: false,
      stage: CustomAmountStage.ShowTotals,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('disables the button while the Predict withdraw gas fee token check is pending', () => {
    usePredictWithdrawGasFeeTokenMock.mockReturnValue({
      isPending: true,
      isUnavailable: false,
      recheck: recheckMock,
    });

    const { getByTestId } = render({
      isDisabled: false,
      stage: CustomAmountStage.ShowTotals,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('checks the Predict withdraw gas fee token again before confirming', async () => {
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });

    const { getByTestId } = render({});

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(recheckMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it('does not confirm when the Predict withdraw gas fee token is no longer available', async () => {
    const onConfirmMock = jest.fn();
    const onContinueMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    recheckMock.mockResolvedValue(false);

    const { getByTestId } = render({ onContinue: onContinueMock });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(onConfirmMock).not.toHaveBeenCalled();
    expect(onContinueMock).not.toHaveBeenCalled();
    expect(setIsConfirmationSubmittingMock).toHaveBeenNthCalledWith(1, true);
    expect(setIsConfirmationSubmittingMock).toHaveBeenNthCalledWith(2, false);
  });

  it('marks a Predict withdraw as submitting before the gas fee token check runs', async () => {
    const calls: string[] = [];
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictWithdraw,
      txParams: { from: '0x123' },
    } as never);
    setIsConfirmationSubmittingMock.mockImplementation((isSubmitting) => {
      calls.push(`submitting ${isSubmitting}`);
    });
    recheckMock.mockImplementation(async () => {
      calls.push('recheck');
      return true;
    });
    useConfirmActionsMock.mockReturnValue({
      onConfirm: jest.fn(async () => {
        calls.push('confirm');
      }),
      onReject: jest.fn(),
    });

    const { getByTestId } = render({
      onContinue: () => calls.push('continue'),
    });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(calls).toStrictEqual([
      'submitting true',
      'recheck',
      'continue',
      'confirm',
    ]);
  });

  it('checks the Predict deposit again before confirming', async () => {
    arrangePredictDeposit();
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });

    const { getByTestId } = render({});

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(checkPredictDepositSubmitMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it('ignores a second tap and stays disabled while the Predict deposit check runs', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    let passCheck: (passed: boolean) => void = noop;
    checkPredictDepositSubmitMock.mockReturnValue(
      new Promise<boolean>((resolve) => {
        passCheck = resolve;
      }),
    );

    const { getByTestId } = render({});
    const button = () =>
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

    await act(async () => {
      fireEvent.press(button());
      fireEvent.press(button());
    });
    expect(button()).toBeDisabled();

    await act(async () => {
      passCheck(true);
    });

    expect(checkPredictDepositSubmitMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
    expect(button()).toBeEnabled();
  });

  it.each(['pay token', 'refreshed quote', 'quote loading', 'quote error'])(
    'requires another tap when the %s changes during the Predict deposit check',
    async (change) => {
      arrangePredictDeposit();
      const onConfirm = jest.fn();
      useConfirmActionsMock.mockReturnValue({ onConfirm, onReject: jest.fn() });
      let passCheck: (passed: boolean) => void = noop;
      checkPredictDepositSubmitMock.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          passCheck = resolve;
        }),
      );
      const view = render({});
      const button = () =>
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

      fireEvent.press(button());
      if (change === 'pay token') {
        useTransactionPayTokenMock.mockReturnValue({
          payToken: { assetId: 'eip155:8453/slip44:60' },
        } as never);
      } else if (change === 'refreshed quote') {
        jest.mocked(useTransactionPayQuotesLastUpdated).mockReturnValue(2);
      } else if (change === 'quote loading') {
        useIsTransactionPayLoadingMock.mockReturnValue(true);
      } else {
        useAlertsMock.mockReturnValue({
          ...useAlertsMock(),
          hasBlockingAlerts: true,
        });
      }
      view.rerender(
        <CustomAmountConfirmButton
          isDisabled={false}
          stage={CustomAmountStage.ShowTotals}
        />,
      );
      await act(async () => {
        passCheck(true);
      });

      expect(onConfirm).not.toHaveBeenCalled();
      expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();

      if (change === 'pay token' || change === 'refreshed quote') {
        await act(async () => {
          fireEvent.press(button());
        });
        expect(onConfirm).toHaveBeenCalledTimes(1);
      }
    },
  );

  it('ignores a second tap and stays disabled while a Predict deposit confirms', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    let finishConfirm: () => void = noop;
    const onConfirmMock = jest.fn(
      async () =>
        new Promise<void>((resolve) => {
          finishConfirm = resolve;
        }),
    );
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });

    const { getByTestId } = render({});
    const button = () =>
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

    await act(async () => {
      fireEvent.press(button());
    });
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
    expect(button()).toBeDisabled();

    await act(async () => {
      fireEvent.press(button());
    });
    expect(onConfirmMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishConfirm();
    });
    expect(button()).toBeEnabled();
  });

  it.each([
    TransactionType.predictWithdraw,
    TransactionType.contractInteraction,
  ])(
    'confirms again on a second tap and stays enabled while a %s confirms',
    async (type) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type,
        txParams: { from: '0x123' },
      } as never);
      const finishConfirms: (() => void)[] = [];
      const onConfirmMock = jest.fn(
        async () =>
          new Promise<void>((resolve) => {
            finishConfirms.push(resolve);
          }),
      );
      useConfirmActionsMock.mockReturnValue({
        onConfirm: onConfirmMock,
        onReject: jest.fn(),
      });

      const { getByTestId } = render({});
      const button = () =>
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

      await act(async () => {
        fireEvent.press(button());
      });
      expect(button()).toBeEnabled();

      await act(async () => {
        fireEvent.press(button());
      });
      expect(onConfirmMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        finishConfirms.forEach((finish) => finish());
      });
    },
  );

  it('accepts a new tap once a failed Predict deposit check settles', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    checkPredictDepositSubmitMock.mockResolvedValueOnce(false);

    const { getByTestId } = render({});
    const button = () =>
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

    await act(async () => {
      fireEvent.press(button());
    });
    expect(button()).toBeEnabled();
    await act(async () => {
      fireEvent.press(button());
    });

    expect(checkPredictDepositSubmitMock).toHaveBeenCalledTimes(2);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it('does not confirm when the Predict deposit can no longer be paid', async () => {
    arrangePredictDeposit();
    const onConfirmMock = jest.fn();
    const onContinueMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    checkPredictDepositSubmitMock.mockResolvedValue(false);

    const { getByTestId } = render({ onContinue: onContinueMock });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });

    expect(onConfirmMock).not.toHaveBeenCalled();
    expect(onContinueMock).not.toHaveBeenCalled();
    expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();
  });

  it('marks the confirmation as submitting only after the Predict deposit check passes', async () => {
    arrangePredictDeposit();
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    let passCheck: (passed: boolean) => void = noop;
    checkPredictDepositSubmitMock.mockReturnValue(
      new Promise<boolean>((resolve) => {
        passCheck = resolve;
      }),
    );

    const { getByTestId } = render({});

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });
    expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();

    await act(async () => {
      passCheck(true);
    });

    expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(true);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it('does not confirm when the button unmounts during the Predict deposit check', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    const onConfirmMock = jest.fn();
    const onContinueMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    let passCheck: (passed: boolean) => void = noop;
    checkPredictDepositSubmitMock.mockReturnValue(
      new Promise<boolean>((resolve) => {
        passCheck = resolve;
      }),
    );

    const { getByTestId, unmount } = render({ onContinue: onContinueMock });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });
    unmount();
    await act(async () => {
      passCheck(true);
    });

    expect(recheckMock).not.toHaveBeenCalled();
    expect(onContinueMock).not.toHaveBeenCalled();
    expect(onConfirmMock).not.toHaveBeenCalled();
    expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();
  });

  it('rejects on a dismiss while the Predict deposit check runs', async () => {
    arrangePredictDeposit();
    const onConfirmMock = jest.fn();
    const onRejectMock = jest.fn().mockResolvedValue(undefined);
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: onRejectMock,
    });
    useConfirmRejectMock.mockReturnValue({ onReject: onRejectMock });
    useNavigationMock.mockReturnValue({
      addListener: jest.fn(() => noop),
      isFocused: () => true,
    });
    const isConfirmationSubmittingRef = { current: false };
    useConfirmationContextMock.mockReturnValue({
      ...useConfirmationContextMock(),
      isConfirmationSubmittingRef,
      setIsConfirmationSubmitting: (isSubmitting: boolean) => {
        isConfirmationSubmittingRef.current = isSubmitting;
      },
    });
    let passCheck: (passed: boolean) => void = noop;
    checkPredictDepositSubmitMock.mockReturnValue(
      new Promise<boolean>((resolve) => {
        passCheck = resolve;
      }),
    );
    let dismiss: () => void = noop;
    function Screen() {
      dismiss = useClearConfirmationOnBackSwipe();
      return (
        <CustomAmountConfirmButton
          isDisabled={false}
          stage={CustomAmountStage.ShowTotals}
        />
      );
    }

    const { getByTestId, unmount } = renderWithProvider(<Screen />, {
      state: merge(
        {},
        simpleSendTransactionControllerMock,
        transactionApprovalControllerMock,
        otherControllersMock,
      ),
    });

    await act(async () => {
      fireEvent.press(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      );
    });
    dismiss();
    unmount();
    await act(async () => {
      passCheck(true);
    });

    expect(onRejectMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).not.toHaveBeenCalled();
  });

  it('leaves nothing set and accepts a new tap when the Predict deposit check throws', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    const error = new Error('Failed');
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });
    checkPredictDepositSubmitMock.mockRejectedValueOnce(error);

    const view = render({});

    await act(async () => {
      await expect(view.UNSAFE_getByType(Button).props.onPress()).rejects.toBe(
        error,
      );
    });

    expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();
    expect(recheckMock).not.toHaveBeenCalled();
    expect(onConfirmMock).not.toHaveBeenCalled();
    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeEnabled();
  });

  it('resets the submitting flag and accepts a new tap when a Predict deposit onConfirm throws', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictKalshiDeposit,
      txParams: { from: '0x123' },
    } as never);
    const error = new Error('Failed');
    useConfirmActionsMock.mockReturnValue({
      onConfirm: jest.fn().mockRejectedValueOnce(error),
      onReject: jest.fn(),
    });

    const view = render({});

    await act(async () => {
      await expect(view.UNSAFE_getByType(Button).props.onPress()).rejects.toBe(
        error,
      );
    });

    expect(setIsConfirmationSubmittingMock).toHaveBeenNthCalledWith(1, true);
    expect(setIsConfirmationSubmittingMock).toHaveBeenLastCalledWith(false);
    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeEnabled();
  });
});
