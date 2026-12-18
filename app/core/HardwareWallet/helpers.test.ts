import {
  getHardwareWalletTypeName,
  getHardwareWalletTypeForAddress,
  getConnectionTipsForWalletType,
  getDeviceIdForAddress,
  requiresBlindSigningForTransaction,
} from './helpers';
import { TransactionType } from '@metamask/transaction-controller';
import { HardwareWalletType } from '@metamask/hw-wallet-sdk';

jest.mock('../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => {
    const translations: Record<string, string> = {
      'hardware_wallet.device_names.ledger': 'Ledger',
      'hardware_wallet.device_names.qr': 'QR Hardware Wallet',
      'hardware_wallet.device_names.hardware_wallet': 'Hardware Wallet',
    };
    return translations[key] ?? key;
  }),
}));

const mockIsHardwareAccount = jest.fn();

jest.mock('../../util/address', () => ({
  isHardwareAccount: (...args: unknown[]) => mockIsHardwareAccount(...args),
}));

jest.mock('../../constants/keyringTypes', () => ({
  __esModule: true,
  default: {
    ledger: 'Ledger Hardware',
    qr: 'QR Hardware Wallet Device',
    oneKey: 'OneKey Hardware',
  },
}));

const mockGetDeviceId = jest.fn();

jest.mock('../Ledger/Ledger', () => ({
  getDeviceId: () => mockGetDeviceId(),
}));

describe('HardwareWallet helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('HardwareWalletType', () => {
    it('has Ledger type', () => {
      expect(HardwareWalletType.Ledger).toBe('ledger');
    });

    it('has QR type', () => {
      expect(HardwareWalletType.Qr).toBe('qr');
    });
  });

  describe('getHardwareWalletTypeName', () => {
    it('returns "Ledger" for Ledger type', () => {
      const name = getHardwareWalletTypeName(HardwareWalletType.Ledger);
      expect(name).toBe('Ledger');
    });

    it('returns "QR Hardware Wallet" for QR type', () => {
      const name = getHardwareWalletTypeName(HardwareWalletType.Qr);
      expect(name).toBe('QR Hardware Wallet');
    });

    it('returns "Hardware Wallet" for undefined type', () => {
      const name = getHardwareWalletTypeName(undefined);
      expect(name).toBe('Hardware Wallet');
    });

    it('returns "Hardware Wallet" for unknown type', () => {
      const name = getHardwareWalletTypeName('unknown' as HardwareWalletType);
      expect(name).toBe('Hardware Wallet');
    });
  });

  describe('getHardwareWalletTypeForAddress', () => {
    const testAddress = '0x1234567890abcdef1234567890abcdef12345678';

    it('returns Ledger for Ledger hardware account', () => {
      // First call with ledger keyring types returns true
      // Second call with qr keyring types returns false
      mockIsHardwareAccount
        .mockReturnValueOnce(true) // isHardwareAccount(address, [ledger])
        .mockReturnValueOnce(false); // isHardwareAccount(address, [qr])

      const result = getHardwareWalletTypeForAddress(testAddress);
      expect(result).toBe(HardwareWalletType.Ledger);
    });

    it('returns QR for QR hardware account', () => {
      // Reset mock and set up fresh implementation
      mockIsHardwareAccount.mockReset();
      // First call with ledger keyring types returns false
      // Second call with qr/oneKey keyring types returns true
      mockIsHardwareAccount
        .mockReturnValueOnce(false) // isHardwareAccount(address, [ledger])
        .mockReturnValueOnce(true); // isHardwareAccount(address, [qr, oneKey])

      const result = getHardwareWalletTypeForAddress(testAddress);
      expect(result).toBe(HardwareWalletType.Qr);
      expect(mockIsHardwareAccount).toHaveBeenNthCalledWith(2, testAddress, [
        'QR Hardware Wallet Device',
        'OneKey Hardware',
      ]);
    });

    it('returns QR for OneKey hardware account', () => {
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(false) // isHardwareAccount(address, [ledger])
        .mockReturnValueOnce(true); // isHardwareAccount(address, [qr, oneKey])

      const result = getHardwareWalletTypeForAddress(testAddress);
      expect(result).toBe(HardwareWalletType.Qr);
      expect(mockIsHardwareAccount).toHaveBeenNthCalledWith(2, testAddress, [
        'QR Hardware Wallet Device',
        'OneKey Hardware',
      ]);
    });

    it('returns undefined for non-hardware account', () => {
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(false) // isHardwareAccount(address, [ledger])
        .mockReturnValueOnce(false); // isHardwareAccount(address, [qr, oneKey])

      const result = getHardwareWalletTypeForAddress(testAddress);
      expect(result).toBeUndefined();
    });

    it('checks Ledger first before QR', () => {
      // Both return true - should return Ledger since it's checked first
      mockIsHardwareAccount.mockReturnValue(true);

      const result = getHardwareWalletTypeForAddress(testAddress);
      expect(result).toBe(HardwareWalletType.Ledger);
    });
  });

  describe('getConnectionTipsForWalletType', () => {
    it('returns Ledger-specific tips for Ledger wallet type', () => {
      const tips = getConnectionTipsForWalletType(HardwareWalletType.Ledger);

      expect(tips).toEqual([
        'hardware_wallet.connecting.tip_unlock',
        'hardware_wallet.connecting.tip_open_app',
        'hardware_wallet.connecting.tip_enable_bluetooth',
      ]);
    });

    it('returns QR-specific tips for QR wallet type', () => {
      const tips = getConnectionTipsForWalletType(HardwareWalletType.Qr);

      expect(tips).toEqual([
        'hardware_wallet.connecting.qr_tip_scan',
        'hardware_wallet.connecting.qr_tip_align',
        'hardware_wallet.connecting.qr_tip_lighting',
      ]);
    });

    it('returns empty array for null wallet type', () => {
      const tips = getConnectionTipsForWalletType(null);

      expect(tips).toEqual([]);
    });
  });

  describe('getDeviceIdForAddress', () => {
    const testAddress = '0x1234567890abcdef1234567890abcdef12345678';

    it('returns the Ledger device id for Ledger accounts', async () => {
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false);
      mockGetDeviceId.mockResolvedValue('ledger-device-id');

      await expect(getDeviceIdForAddress(testAddress)).resolves.toBe(
        'ledger-device-id',
      );
      expect(mockGetDeviceId).toHaveBeenCalledTimes(1);
    });

    it('falls back to undefined when Ledger device id lookup times out', async () => {
      jest.useFakeTimers();
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false);
      mockGetDeviceId.mockReturnValueOnce(
        // eslint-disable-next-line no-empty-function
        new Promise(() => {}),
      );

      const resultPromise = getDeviceIdForAddress(testAddress);
      await jest.advanceTimersByTimeAsync(6000);
      await expect(resultPromise).resolves.toBeUndefined();
      jest.useRealTimers();
    });

    it('returns undefined for QR accounts', async () => {
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true);

      await expect(getDeviceIdForAddress(testAddress)).resolves.toBeUndefined();
      expect(mockGetDeviceId).not.toHaveBeenCalled();
    });

    it('returns undefined for non-hardware accounts', async () => {
      mockIsHardwareAccount.mockReset();
      mockIsHardwareAccount
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(false);

      await expect(getDeviceIdForAddress(testAddress)).resolves.toBeUndefined();
      expect(mockGetDeviceId).not.toHaveBeenCalled();
    });
  });
});

describe('requiresBlindSigningForTransaction', () => {
  it.each([
    {
      description: 'a simpleSend without calldata',
      type: TransactionType.simpleSend,
      data: undefined,
      expected: false,
    },
    {
      description: 'a simpleSend with empty calldata',
      type: TransactionType.simpleSend,
      data: '0x',
      expected: false,
    },
    {
      description: 'a simpleSend with calldata',
      type: TransactionType.simpleSend,
      data: '0x123456',
      expected: true,
    },
    {
      description: 'a non-simpleSend type',
      type: TransactionType.tokenMethodTransfer,
      data: undefined,
      expected: true,
    },
  ] as const)(
    'returns $expected for $description',
    ({ type, data, expected }) => {
      expect(
        requiresBlindSigningForTransaction({
          type,
          txParams: { data },
        } as never),
      ).toBe(expected);
    },
  );

  it('returns true for a simpleSend with batch transactions', () => {
    expect(
      requiresBlindSigningForTransaction({
        type: TransactionType.simpleSend,
        txParams: { data: '0x' },
        batchTransactions: [{ type: TransactionType.tokenMethodTransfer }],
      } as never),
    ).toBe(true);
  });

  it('returns true when the transaction is missing', () => {
    expect(requiresBlindSigningForTransaction(undefined)).toBe(true);
  });
});
