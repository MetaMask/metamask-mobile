import { ApprovalType } from '@metamask/controller-utils';
import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { renderHook } from '@testing-library/react-hooks';
import { useNavigation, useRoute } from '@react-navigation/native';
import { BackHandler } from 'react-native';
import { useSelector } from 'react-redux';
import { selectTransactionMetadataById } from '../../../../../selectors/transactionController';
import Logger from '../../../../../util/Logger';
import Device from '../../../../../util/device';
import useApprovalRequest from '../useApprovalRequest';
import { useConfirmReject } from '../useConfirmReject';
import { useFullScreenConfirmation } from './useFullScreenConfirmation';
import useClearConfirmationOnBackSwipe from './useClearConfirmationOnBackSwipe';
import { useConfirmationContext } from '../../context/confirmation-context';

function createTransactionMeta(
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta {
  return {
    chainId: '0x1',
    id: 'approval-1',
    networkClientId: 'mainnet',
    status: TransactionStatus.unapproved,
    time: 1727282253048,
    txParams: {
      from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
    },
    type: TransactionType.perpsDeposit,
    ...overrides,
  };
}

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
  useRoute: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../../selectors/transactionController', () => ({
  selectTransactionMetadataById: jest.fn(),
}));

jest.mock('../useApprovalRequest', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../useConfirmReject', () => ({
  useConfirmReject: jest.fn(),
}));

jest.mock('../../../../../util/device', () => ({
  isIos: jest.fn(),
  isAndroid: jest.fn(),
}));

jest.mock('./useFullScreenConfirmation', () => ({
  useFullScreenConfirmation: jest.fn(),
}));

jest.mock('../../context/confirmation-context', () => ({
  useConfirmationContext: jest.fn(),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

describe('useClearConfirmationOnBackSwipe', () => {
  const mockUnsubscribe = jest.fn();
  const mockAddListener = jest.fn().mockReturnValue(mockUnsubscribe);
  const mockBackHandlerRemove = jest.fn();
  const mockOnReject = jest.fn();
  const mockIsFocused = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);

    (useNavigation as jest.Mock).mockReturnValue({
      addListener: mockAddListener,
      goBack: jest.fn(),
      isFocused: mockIsFocused,
    });
    (useRoute as jest.Mock).mockReturnValue({ params: {} });
    (useApprovalRequest as jest.Mock).mockReturnValue({
      approvalRequest: {
        id: 'approval-1',
        type: ApprovalType.Transaction,
      },
    });
    jest
      .mocked(selectTransactionMetadataById)
      .mockReturnValue(createTransactionMeta());
    jest.mocked(useSelector).mockImplementation((selector) => selector({}));

    mockOnReject.mockResolvedValue(undefined);
    (useConfirmReject as jest.Mock).mockReturnValue({
      onReject: mockOnReject,
    });

    (useConfirmationContext as jest.Mock).mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      isConfirmationSubmittingRef: { current: false },
    });

    jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({
      remove: mockBackHandlerRemove,
    });
  });

  it('does not set up listeners if confirmation is not full screen', () => {
    (useFullScreenConfirmation as jest.Mock).mockReturnValue({
      isFullScreenConfirmation: false,
    });

    renderHook(() => useClearConfirmationOnBackSwipe());

    expect(mockAddListener).not.toHaveBeenCalled();
    expect(mockOnReject).not.toHaveBeenCalled();
  });

  describe('iOS behavior', () => {
    beforeEach(() => {
      (Device.isIos as jest.Mock).mockReturnValue(true);
      (Device.isAndroid as jest.Mock).mockReturnValue(false);
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: true,
      });
    });

    it('adds a beforeRemove listener when mounted', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());

      expect(mockAddListener).toHaveBeenCalledTimes(1);
      expect(mockAddListener).toHaveBeenCalledWith(
        'beforeRemove',
        expect.any(Function),
      );
    });

    it('calls onReject with skipNavigation when beforeRemove is triggered', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: jest.fn() });

      expect(mockOnReject).toHaveBeenCalledTimes(1);
      expect(mockOnReject).toHaveBeenCalledWith(undefined, true);
    });

    it('does not reject on beforeRemove when confirmation is submitting', () => {
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: false },
        isConfirmationSubmittingRef: { current: true },
      });

      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: jest.fn() });

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('reads the submitting ref at beforeRemove event time', () => {
      const isConfirmationSubmittingRef = { current: false };
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: false },
        isConfirmationSubmittingRef,
      });

      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      isConfirmationSubmittingRef.current = true;
      beforeRemoveCallback({ preventDefault: jest.fn() });

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject twice when beforeRemove fires multiple times', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: jest.fn() });
      beforeRemoveCallback({ preventDefault: jest.fn() });

      expect(mockOnReject).toHaveBeenCalledTimes(1);
    });

    it('intercepts beforeRemove and calls the handler when mmPayRequestInProgressNavHandler is set', () => {
      const mockPreventDefault = jest.fn();
      const mockHandler = jest.fn();
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: mockHandler },
        isConfirmationSubmittingRef: { current: false },
      });

      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: mockPreventDefault });

      expect(mockPreventDefault).toHaveBeenCalledTimes(1);
      expect(mockHandler).toHaveBeenCalledTimes(1);
      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('calls unsubscribe when unmounted', () => {
      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it('rejects pending confirmation on unmount if not already rejected or submitting', () => {
      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).toHaveBeenCalledTimes(1);
      expect(mockOnReject).toHaveBeenCalledWith(undefined, true);
    });

    it('rejects pending confirmation on unmount when forceBottomSheet is true', () => {
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: false,
      });
      (useRoute as jest.Mock).mockReturnValue({
        params: { forceBottomSheet: true },
      });

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).toHaveBeenCalledTimes(1);
      expect(mockOnReject).toHaveBeenCalledWith(undefined, true);
    });

    it('does not reject on unmount when confirmation is neither full screen nor forced bottom sheet', () => {
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: false,
      });

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject a signature approval on unmount', () => {
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: false,
      });
      (useRoute as jest.Mock).mockReturnValue({
        params: { forceBottomSheet: true },
      });
      (useApprovalRequest as jest.Mock).mockReturnValue({
        approvalRequest: {
          id: 'signature-1',
          type: ApprovalType.PersonalSign,
        },
      });
      jest.mocked(selectTransactionMetadataById).mockReturnValue(undefined);

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject a non-pay dapp transaction on unmount', () => {
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: false,
      });
      (useRoute as jest.Mock).mockReturnValue({
        params: { forceBottomSheet: true },
      });
      jest.mocked(selectTransactionMetadataById).mockReturnValue(
        createTransactionMeta({
          id: 'dapp-tx-1',
          type: TransactionType.contractInteraction,
        }),
      );

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject an already submitted pay transaction on unmount', () => {
      jest.mocked(selectTransactionMetadataById).mockReturnValue(
        createTransactionMeta({
          status: TransactionStatus.submitted,
        }),
      );

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject on unmount when confirmation is submitting', () => {
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: false },
        isConfirmationSubmittingRef: { current: true },
      });

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject on unmount when approval request is already cleared', () => {
      (useApprovalRequest as jest.Mock).mockReturnValue({
        approvalRequest: undefined,
      });

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('logs when rejecting the confirmation on unmount fails', async () => {
      mockOnReject.mockRejectedValueOnce(new Error('unmount reject failed'));

      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      await Promise.resolve();
      await Promise.resolve();

      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('resets rejection guard when approval request id changes', () => {
      const { rerender, unmount } = renderHook(() =>
        useClearConfirmationOnBackSwipe(),
      );
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: jest.fn() });
      expect(mockOnReject).toHaveBeenCalledTimes(1);

      (useApprovalRequest as jest.Mock).mockReturnValue({
        approvalRequest: {
          id: 'approval-2',
          type: ApprovalType.Transaction,
        },
      });
      rerender();

      unmount();
      expect(mockOnReject).toHaveBeenCalledTimes(2);
    });

    it('does not set up Android back handler', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());

      expect(BackHandler.addEventListener).not.toHaveBeenCalled();
    });
  });

  describe('Android behavior', () => {
    beforeEach(() => {
      (Device.isIos as jest.Mock).mockReturnValue(false);
      (Device.isAndroid as jest.Mock).mockReturnValue(true);
      (useFullScreenConfirmation as jest.Mock).mockReturnValue({
        isFullScreenConfirmation: true,
      });
    });

    it('adds a hardware back press listener when mounted', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());

      expect(BackHandler.addEventListener).toHaveBeenCalledWith(
        'hardwareBackPress',
        expect.any(Function),
      );
    });

    it('calls onReject when hardware back press is triggered', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());
      const backHandlerCallback = (BackHandler.addEventListener as jest.Mock)
        .mock.calls[0][1];
      const result = backHandlerCallback();

      expect(mockOnReject).toHaveBeenCalledTimes(1);
      expect(mockOnReject).toHaveBeenCalledWith(undefined, false);
      expect(result).toBe(true);
    });

    it('logs when rejecting the confirmation fails', async () => {
      mockOnReject.mockRejectedValueOnce(new Error('reject failed'));

      renderHook(() => useClearConfirmationOnBackSwipe());
      const backHandlerCallback = (BackHandler.addEventListener as jest.Mock)
        .mock.calls[0][1];
      const result = backHandlerCallback();

      await Promise.resolve();
      await Promise.resolve();

      expect(result).toBe(true);
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('ignores hardware back when the confirmation is not focused', () => {
      mockIsFocused.mockReturnValue(false);

      renderHook(() => useClearConfirmationOnBackSwipe());
      const backHandlerCallback = (BackHandler.addEventListener as jest.Mock)
        .mock.calls[0][1];
      const result = backHandlerCallback();

      expect(result).toBe(false);
      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('does not reject on hardware back when confirmation is submitting', () => {
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: false },
        isConfirmationSubmittingRef: { current: true },
      });

      renderHook(() => useClearConfirmationOnBackSwipe());
      const backHandlerCallback = (BackHandler.addEventListener as jest.Mock)
        .mock.calls[0][1];
      backHandlerCallback();

      expect(mockOnReject).not.toHaveBeenCalled();
    });

    it('removes back handler listener when unmounted', () => {
      const { unmount } = renderHook(() => useClearConfirmationOnBackSwipe());
      unmount();

      expect(mockBackHandlerRemove).toHaveBeenCalledTimes(1);
    });

    it('adds a beforeRemove listener when mounted', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());

      expect(mockAddListener).toHaveBeenCalledWith(
        'beforeRemove',
        expect.any(Function),
      );
    });

    it('calls onReject with skipNavigation when beforeRemove is triggered', () => {
      renderHook(() => useClearConfirmationOnBackSwipe());
      const beforeRemoveCallback = mockAddListener.mock.calls.find(
        ([eventName]: [string]) => eventName === 'beforeRemove',
      )?.[1];

      beforeRemoveCallback({ preventDefault: jest.fn() });

      expect(mockOnReject).toHaveBeenCalledTimes(1);
      expect(mockOnReject).toHaveBeenCalledWith(undefined, true);
    });

    it('intercepts hardware back when mmPayRequestInProgressNavHandler is true', () => {
      (useConfirmationContext as jest.Mock).mockReturnValue({
        mmPayRequestInProgressNavHandler: { current: true },
        isConfirmationSubmittingRef: { current: false },
      });

      renderHook(() => useClearConfirmationOnBackSwipe());
      const backHandlerCallback = (BackHandler.addEventListener as jest.Mock)
        .mock.calls[0][1];
      const result = backHandlerCallback();

      expect(result).toBe(true);
      expect(mockOnReject).not.toHaveBeenCalled();
    });
  });
});
