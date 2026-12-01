import { executeHardwareWalletOperation } from './executeHardwareWalletOperation';

const mockGetDeviceIdForAddress = jest.fn();
const mockIsUserCancellation = jest.fn().mockReturnValue(false);
const mockVerifyLedgerAccountOwnership = jest.fn().mockResolvedValue(undefined);

jest.mock('./helpers', () => ({
  getDeviceIdForAddress: (...args: unknown[]) =>
    mockGetDeviceIdForAddress(...args),
}));

jest.mock('./errors', () => ({
  isUserCancellation: (...args: unknown[]) => mockIsUserCancellation(...args),
}));

jest.mock('./verifyLedgerAccountOwnership', () => ({
  verifyLedgerAccountOwnership: (...args: unknown[]) =>
    mockVerifyLedgerAccountOwnership(...args),
}));

describe('executeHardwareWalletOperation', () => {
  const ensureDeviceReady = jest.fn();
  const showAwaitingConfirmation = jest.fn();
  const hideAwaitingConfirmation = jest.fn();
  const showHardwareWalletError = jest.fn();
  const setPendingOperationAddress = jest.fn();
  const execute = jest.fn();
  const onError = jest.fn();
  const onRejected = jest.fn();

  const baseOptions = {
    address: '0x123',
    operationType: 'transaction' as const,
    ensureDeviceReady,
    setPendingOperationAddress,
    showAwaitingConfirmation,
    hideAwaitingConfirmation,
    showHardwareWalletError,
    onError,
    execute,
    onRejected,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetDeviceIdForAddress.mockResolvedValue('device-123');
    mockVerifyLedgerAccountOwnership.mockResolvedValue(undefined);
    ensureDeviceReady.mockResolvedValue(true);
    execute.mockResolvedValue(undefined);
    onError.mockResolvedValue(false);
  });

  it('resolves the device id before checking readiness', async () => {
    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      true,
    );

    expect(mockGetDeviceIdForAddress).toHaveBeenCalledWith('0x123');
    expect(ensureDeviceReady).toHaveBeenCalledWith('device-123');
  });

  it('sets the pending operation address at the start and clears it in the finally block', async () => {
    await executeHardwareWalletOperation(baseOptions);

    expect(setPendingOperationAddress).toHaveBeenNthCalledWith(1, '0x123');
    expect(setPendingOperationAddress).toHaveBeenLastCalledWith(null);
  });

  it('shows awaiting confirmation while executing the operation', async () => {
    await executeHardwareWalletOperation(baseOptions);

    expect(showAwaitingConfirmation).toHaveBeenCalledWith(
      'transaction',
      expect.any(Function),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(hideAwaitingConfirmation).toHaveBeenCalledTimes(1);
    expect(onRejected).not.toHaveBeenCalled();
  });

  it('skips awaiting confirmation UI when showConfirmation is false', async () => {
    await expect(
      executeHardwareWalletOperation({
        ...baseOptions,
        showConfirmation: false,
      }),
    ).resolves.toBe(true);

    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
    expect(onRejected).not.toHaveBeenCalled();
  });

  it('still invokes onRejected on error when showConfirmation is false (no confirmation UI shown)', async () => {
    execute.mockRejectedValueOnce(new Error('signing failed'));

    await expect(
      executeHardwareWalletOperation({
        ...baseOptions,
        showConfirmation: false,
      }),
    ).resolves.toBe(false);

    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('rejects when the device is not ready', async () => {
    ensureDeviceReady.mockResolvedValue(false);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('verifies account ownership before the awaiting sheet and execute for a Ledger address', async () => {
    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      true,
    );

    expect(mockVerifyLedgerAccountOwnership).toHaveBeenCalledWith('0x123');
    expect(ensureDeviceReady.mock.invocationCallOrder[0]).toBeLessThan(
      mockVerifyLedgerAccountOwnership.mock.invocationCallOrder[0],
    );
    expect(
      mockVerifyLedgerAccountOwnership.mock.invocationCallOrder[0],
    ).toBeLessThan(showAwaitingConfirmation.mock.invocationCallOrder[0]);
    expect(showAwaitingConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
      execute.mock.invocationCallOrder[0],
    );
  });

  it('skips ownership verification when no device id resolves', async () => {
    mockGetDeviceIdForAddress.mockResolvedValue(undefined);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      true,
    );

    expect(mockVerifyLedgerAccountOwnership).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('shows the hardware wallet error, rejects and returns false when ownership verification fails', async () => {
    const ownershipError = new Error('wrong seed');
    mockVerifyLedgerAccountOwnership.mockRejectedValueOnce(ownershipError);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(showHardwareWalletError).toHaveBeenCalledWith(ownershipError);
    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('shows the hardware wallet error for unexpected operation errors', async () => {
    const error = new Error('signing failed');
    execute.mockRejectedValueOnce(error);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(hideAwaitingConfirmation).toHaveBeenCalledTimes(1);
    expect(showHardwareWalletError).toHaveBeenCalledWith(error);
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('lets callers handle non-user cancellations without showing the shared hardware wallet error', async () => {
    const error = new Error('keystone cancelled');
    execute.mockRejectedValueOnce(error);
    onError.mockResolvedValueOnce(true);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(onError).toHaveBeenCalledWith(error);
    expect(showHardwareWalletError).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('does not show hardware wallet errors for user cancellations', async () => {
    const error = new Error('User rejected');
    execute.mockRejectedValueOnce(error);
    mockIsUserCancellation.mockReturnValueOnce(true);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(showHardwareWalletError).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('rejects only once when the awaiting confirmation cancel callback fires after an error', async () => {
    let cancelCallback: (() => void) | undefined;
    showAwaitingConfirmation.mockImplementation(
      (_operationType: string, onReject?: () => void) => {
        cancelCallback = onReject;
      },
    );
    execute.mockRejectedValueOnce(new Error('fail'));

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );
    cancelCallback?.();

    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('works without setPendingOperationAddress provided', async () => {
    const { setPendingOperationAddress: _, ...optionsWithoutSetter } =
      baseOptions;

    await expect(
      executeHardwareWalletOperation(optionsWithoutSetter),
    ).resolves.toBe(true);

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('works without onRejected provided', async () => {
    const { onRejected: _, ...optionsWithoutReject } = baseOptions;

    await expect(
      executeHardwareWalletOperation(optionsWithoutReject),
    ).resolves.toBe(true);
  });

  it('passes message operationType to showAwaitingConfirmation', async () => {
    await expect(
      executeHardwareWalletOperation({
        ...baseOptions,
        operationType: 'message',
      }),
    ).resolves.toBe(true);

    expect(showAwaitingConfirmation).toHaveBeenCalledWith(
      'message',
      expect.any(Function),
    );
  });

  it('skips hardware wallet error when cancel callback fires before execute throws', async () => {
    let cancelCallback: (() => void) | undefined;
    showAwaitingConfirmation.mockImplementation(
      (_operationType: string, onReject?: () => void) => {
        cancelCallback = onReject;
      },
    );
    execute.mockImplementation(async () => {
      cancelCallback?.();
      throw new Error('fail');
    });

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(showHardwareWalletError).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('shows the hardware wallet error when device id lookup fails', async () => {
    const error = new Error('device lookup failed');
    mockGetDeviceIdForAddress.mockRejectedValueOnce(error);

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(showHardwareWalletError).toHaveBeenCalledWith(error);
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not call hideAwaitingConfirmation when the error occurs before showAwaitingConfirmation', async () => {
    const error = new Error('device lookup failed');
    mockGetDeviceIdForAddress.mockRejectedValueOnce(error);

    await executeHardwareWalletOperation(baseOptions);

    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
  });

  it('does not call hideAwaitingConfirmation when ensureDeviceReady throws before showAwaitingConfirmation', async () => {
    const error = new Error('BLE connection failed');
    ensureDeviceReady.mockRejectedValueOnce(error);

    await executeHardwareWalletOperation(baseOptions);

    expect(showAwaitingConfirmation).not.toHaveBeenCalled();
    expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
  });

  it('clears pending operation address in finally block even on error', async () => {
    execute.mockRejectedValueOnce(new Error('fail'));

    await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
      false,
    );

    expect(setPendingOperationAddress).toHaveBeenNthCalledWith(1, '0x123');
    expect(setPendingOperationAddress).toHaveBeenLastCalledWith(null);
  });

  describe('showConfirmation option', () => {
    it('defaults showConfirmation to true and shows/hides the awaiting-confirmation UI', async () => {
      await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
        true,
      );

      expect(showAwaitingConfirmation).toHaveBeenCalledTimes(1);
      expect(hideAwaitingConfirmation).toHaveBeenCalledTimes(1);
      expect(execute).toHaveBeenCalledTimes(1);
    });

    it('skips showAwaitingConfirmation when showConfirmation is false', async () => {
      await expect(
        executeHardwareWalletOperation({
          ...baseOptions,
          showConfirmation: false,
        }),
      ).resolves.toBe(true);

      expect(showAwaitingConfirmation).not.toHaveBeenCalled();
      expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
      expect(execute).toHaveBeenCalledTimes(1);
    });

    it('does not call showAwaitingConfirmation when ensureDeviceReady fails and showConfirmation is false', async () => {
      ensureDeviceReady.mockResolvedValue(false);

      await expect(
        executeHardwareWalletOperation({
          ...baseOptions,
          showConfirmation: false,
        }),
      ).resolves.toBe(false);

      expect(showAwaitingConfirmation).not.toHaveBeenCalled();
      expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
      expect(execute).not.toHaveBeenCalled();
    });

    it('does not call showAwaitingConfirmation when getDeviceIdForAddress fails and showConfirmation is false', async () => {
      mockGetDeviceIdForAddress.mockRejectedValueOnce(
        new Error('lookup failed'),
      );

      await expect(
        executeHardwareWalletOperation({
          ...baseOptions,
          showConfirmation: false,
        }),
      ).resolves.toBe(false);

      expect(showAwaitingConfirmation).not.toHaveBeenCalled();
      expect(hideAwaitingConfirmation).not.toHaveBeenCalled();
      expect(execute).not.toHaveBeenCalled();
    });

    it('calls hideAwaitingConfirmation only once on error when showConfirmation is true', async () => {
      execute.mockRejectedValueOnce(new Error('fail'));

      await expect(executeHardwareWalletOperation(baseOptions)).resolves.toBe(
        false,
      );

      expect(showAwaitingConfirmation).toHaveBeenCalledTimes(1);
      // Once in the success path (via catch), not twice
      expect(hideAwaitingConfirmation).toHaveBeenCalledTimes(1);
    });
  });
});
