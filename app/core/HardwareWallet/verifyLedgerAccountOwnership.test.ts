import { ErrorCode } from '@metamask/hw-wallet-sdk';
import { verifyLedgerAccountOwnership } from './verifyLedgerAccountOwnership';

const mockGetDeviceId = jest.fn();
const mockUnlockLedgerAccountByAddress = jest.fn();

jest.mock('../Ledger/Ledger', () => ({
  getDeviceId: (...args: unknown[]) => mockGetDeviceId(...args),
  unlockLedgerAccountByAddress: (...args: unknown[]) =>
    mockUnlockLedgerAccountByAddress(...args),
}));

jest.mock('../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => key),
}));

jest.mock('../SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
  },
}));

const MIXED_CASE_ADDRESS = '0x1234567890AbCdEf1234567890aBcdef12345678';
const LOWERCASE_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';
const OTHER_ADDRESS = '0xabcdef1234567890abcdef1234567890abcdef12';
const SEED_MISMATCH_MESSAGE =
  'Ledger: Account 0x1234567890abcdef1234567890abcdef12345678 does not belong to the connected device';

// Monotonic across tests: the memo is module state, so each test needs a
// deviceId no earlier test could have used for its memo keys.
let deviceIdCounter = 0;

const createDeviceId = (): string => {
  deviceIdCounter += 1;
  return `device-${deviceIdCounter}`;
};

describe('verifyLedgerAccountOwnership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('passes the lowercase address to the keyring and memoizes the result', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockResolvedValue(undefined);

    await verifyLedgerAccountOwnership(MIXED_CASE_ADDRESS);

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(1);
    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledWith(
      LOWERCASE_ADDRESS,
    );

    await verifyLedgerAccountOwnership(MIXED_CASE_ADDRESS);

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(1);
  });

  it('rejects with DeviceUsedElsewhere on a seed-mismatch message and memoizes nothing', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockRejectedValueOnce(
      new Error(SEED_MISMATCH_MESSAGE),
    );

    await expect(
      verifyLedgerAccountOwnership(LOWERCASE_ADDRESS),
    ).rejects.toMatchObject({ code: ErrorCode.DeviceUsedElsewhere });

    mockUnlockLedgerAccountByAddress.mockResolvedValueOnce(undefined);
    await expect(
      verifyLedgerAccountOwnership(LOWERCASE_ADDRESS),
    ).resolves.toBeUndefined();

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });

  it('resolves without memoizing when no derivation path is recorded', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockRejectedValueOnce(
      new Error(
        `Ledger: Account for address '${MIXED_CASE_ADDRESS}' not found`,
      ),
    );

    await expect(
      verifyLedgerAccountOwnership(MIXED_CASE_ADDRESS),
    ).resolves.toBeUndefined();

    mockUnlockLedgerAccountByAddress.mockResolvedValueOnce(undefined);
    await expect(
      verifyLedgerAccountOwnership(MIXED_CASE_ADDRESS),
    ).resolves.toBeUndefined();

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });

  it('resolves without memoizing on a transport error, so the next call checks again', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockRejectedValueOnce(
      new Error('Ledger: Unknown error while unlocking account'),
    );

    await expect(
      verifyLedgerAccountOwnership(LOWERCASE_ADDRESS),
    ).resolves.toBeUndefined();

    mockUnlockLedgerAccountByAddress.mockResolvedValueOnce(undefined);
    await expect(
      verifyLedgerAccountOwnership(LOWERCASE_ADDRESS),
    ).resolves.toBeUndefined();

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });

  it('resolves without memoizing when the lookup times out', async () => {
    jest.useFakeTimers();
    mockGetDeviceId.mockReturnValue(new Promise<string>(() => undefined));

    const pending = verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);
    await jest.advanceTimersByTimeAsync(5000);

    await expect(pending).resolves.toBeUndefined();
    expect(mockUnlockLedgerAccountByAddress).not.toHaveBeenCalled();
  });

  it('skips the keyring call on a memo hit for the same device and address in a different case', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockResolvedValue(undefined);

    await verifyLedgerAccountOwnership(OTHER_ADDRESS.toUpperCase());
    await verifyLedgerAccountOwnership(OTHER_ADDRESS.toLowerCase());

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(1);
    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledWith(
      OTHER_ADDRESS.toLowerCase(),
    );
  });

  it('checks again for a new address on the same device', async () => {
    mockGetDeviceId.mockResolvedValue(createDeviceId());
    mockUnlockLedgerAccountByAddress.mockResolvedValue(undefined);

    await verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);
    await verifyLedgerAccountOwnership(OTHER_ADDRESS);

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });

  it('checks again when the device id changes', async () => {
    mockGetDeviceId
      .mockResolvedValueOnce('device-a')
      .mockResolvedValueOnce('device-b');
    mockUnlockLedgerAccountByAddress.mockResolvedValue(undefined);

    await verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);
    await verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });

  it('checks but never memoizes while the keyring has no device id', async () => {
    mockGetDeviceId.mockResolvedValue('');
    mockUnlockLedgerAccountByAddress.mockResolvedValue(undefined);

    await verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);
    await verifyLedgerAccountOwnership(LOWERCASE_ADDRESS);

    expect(mockUnlockLedgerAccountByAddress).toHaveBeenCalledTimes(2);
  });
});
