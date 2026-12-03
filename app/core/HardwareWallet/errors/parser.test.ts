import {
  ErrorCode,
  HardwareWalletError,
  Severity,
  Category,
  HardwareWalletType,
  DMK_MESSAGE_PATTERNS,
} from '@metamask/hw-wallet-sdk';
import { LOCAL_MESSAGE_PATTERNS, parseErrorByType } from './parser';
import { LedgerCommunicationErrors } from '../../Ledger/ledgerErrors';
import {
  LedgerKeyring,
  type LedgerBridge,
  type LedgerBridgeOptions,
} from '@metamask/eth-ledger-bridge-keyring';
import { getChecksumAddress, type Hex } from '@metamask/utils';

jest.mock('../../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => key),
}));

describe('parseErrorByType', () => {
  const walletType = HardwareWalletType.Ledger;

  describe('when error is already a HardwareWalletError', () => {
    it('returns the error unchanged', () => {
      const existingError = new HardwareWalletError('Test error', {
        code: ErrorCode.DeviceDisconnected,
        severity: Severity.Err,
        category: Category.Connection,
        userMessage: 'Device disconnected',
      });

      const result = parseErrorByType(existingError, walletType);

      expect(result).toBe(existingError);
    });

    it('reports a Ledger rebind rejection as the wrong device while signing', () => {
      const rebindError = new HardwareWalletError(
        'A different Ledger is already bound; multi-device is not supported',
        {
          code: ErrorCode.DeviceMultipleConnected,
          severity: Severity.Err,
          category: Category.DeviceState,
          userMessage: 'Ledger already connected',
        },
      );

      const result = parseErrorByType(rebindError, walletType, {
        isSigning: true,
      });

      expect(result).toMatchObject({
        code: ErrorCode.DeviceUsedElsewhere,
        userMessage: expect.stringMatching(
          /^hardware_wallet\.errors\.wrong_device_signing\b/,
        ),
      });
    });

    it('keeps a Ledger rebind rejection unchanged outside signing', () => {
      const rebindError = new HardwareWalletError('rebind', {
        code: ErrorCode.DeviceMultipleConnected,
        severity: Severity.Err,
        category: Category.DeviceState,
        userMessage: 'Ledger already connected',
      });

      expect(parseErrorByType(rebindError, walletType)).toBe(rebindError);
      expect(
        parseErrorByType(rebindError, walletType, { isSigning: false }),
      ).toBe(rebindError);
    });

    it('keeps other codes unchanged while signing', () => {
      const existingError = new HardwareWalletError('Test error', {
        code: ErrorCode.DeviceDisconnected,
        severity: Severity.Err,
        category: Category.Connection,
        userMessage: 'Device disconnected',
      });

      expect(
        parseErrorByType(existingError, walletType, { isSigning: true }),
      ).toBe(existingError);
    });
  });

  describe('when error has explicit ErrorCode', () => {
    it('parses object with code property', () => {
      const error = {
        code: ErrorCode.BluetoothDisabled,
        message: 'Bluetooth is off',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothDisabled);
      expect(result).toBeInstanceOf(HardwareWalletError);
    });

    it('re-parses ErrorCode.Unknown objects', () => {
      const error = {
        code: ErrorCode.Unknown,
        message:
          'Please enable Blind signing or Contract data in the Ethereum app Settings',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });
  });

  describe('when error is LedgerCommunicationErrors enum', () => {
    it('parses LedgerDisconnected', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.LedgerDisconnected,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses LedgerHasPendingConfirmation', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.LedgerHasPendingConfirmation,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.UserConfirmationRequired);
    });

    it('parses FailedToOpenApp', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.FailedToOpenApp,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });

    it('parses EthAppNotOpen', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.EthAppNotOpen,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });

    it('parses UserRefusedConfirmation', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.UserRefusedConfirmation,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.UserRejected);
    });

    it('parses LedgerIsLocked', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.LedgerIsLocked,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('parses BlindSignError', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.BlindSignError,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses DeviceUnresponsive', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.DeviceUnresponsive,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceUnresponsive);
    });

    it('parses UnknownError', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.UnknownError,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('parses FailedToCloseApp', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.FailedToCloseApp,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });

    it('parses NotSupported as Unknown', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.NotSupported,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('parses AppIsNotInstalled', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.AppIsNotInstalled,
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceMissingCapability);
    });

    it('parses NonceTooLow as Unknown', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.NonceTooLow,
        walletType,
      );

      // NonceTooLow falls through to default case
      expect(result.code).toBe(ErrorCode.Unknown);
    });
  });

  describe('when error is object with code property as string', () => {
    it('parses object with LedgerCommunicationErrors code', () => {
      const error = { code: LedgerCommunicationErrors.LedgerDisconnected };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });
  });

  describe('when error is an Error with a name', () => {
    it('parses DisconnectedDevice', () => {
      const error = new Error('Device disconnected');
      error.name = 'DisconnectedDevice';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses DisconnectedDeviceDuringOperation', () => {
      const error = new Error('Disconnected during operation');
      error.name = 'DisconnectedDeviceDuringOperation';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses legacy BLE "Failed to open transport" as BluetoothConnectionFailed', () => {
      const error = new Error('Failed to open transport');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothConnectionFailed);
    });

    it('parses DMK "No cached DiscoveredDevice" as DeviceDisconnected', () => {
      const error = new Error(
        'No cached DiscoveredDevice for deviceId: ABC-123',
      );

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it.each([
      'Ledger: Account 0x1234 does not belong to the connected device',
      'The connected device is not the correct device for your accounts',
      // Full localized copy: contains "Disconnect it and connect…" which must
      // NOT be shadowed by the generic 'disconnected' pattern.
      'The connected Ledger is not the correct device for your accounts. Disconnect it and connect the Ledger used to add them',
    ])('parses wrong-device message "%s" as DeviceUsedElsewhere', (message) => {
      const result = parseErrorByType(new Error(message), walletType);

      expect(result.code).toBe(ErrorCode.DeviceUsedElsewhere);
    });

    it('parses LockedDeviceError', () => {
      const error = new Error('Device is locked');
      error.name = 'LockedDeviceError';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('parses TransportOpenUserCancelled', () => {
      const error = new Error('User cancelled');
      error.name = 'TransportOpenUserCancelled';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserCancelled);
    });

    it('parses LedgerTimeoutError', () => {
      const error = new Error('Timeout');
      error.name = 'LedgerTimeoutError';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceUnresponsive);
    });
  });

  describe('when error is TransportStatusError with status code', () => {
    it('parses known status code 0x6985 (user rejected)', () => {
      const error = new Error('User rejected');
      error.name = 'TransportStatusError';
      (error as Error & { statusCode: number }).statusCode = 0x6985;

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserRejected);
    });

    it('parses 0x6985 as blind signing when message indicates signing', () => {
      const error = new Error('Blind signing is disabled');
      error.name = 'TransportStatusError';
      (error as Error & { statusCode: number }).statusCode = 0x6985;

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses known status code 0x5515 (device locked)', () => {
      const error = new Error('Device locked');
      error.name = 'TransportStatusError';
      (error as Error & { statusCode: number }).statusCode = 0x5515;

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('returns null for TransportStatusError without status code', () => {
      const error = new Error('Unknown transport error');
      error.name = 'TransportStatusError';
      // No statusCode property

      const result = parseErrorByType(error, walletType);

      // Should fall through to message parsing or unknown
      expect(result.code).toBeDefined();
    });
  });

  describe('when error has additional status codes (mobile-specific)', () => {
    it('does not parse 0x6a15 from message only (no TransportStatusError)', () => {
      const error = new Error('Ledger error 0x6a15');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('does not parse status code from message only (no TransportStatusError)', () => {
      const error = new Error('Ledger error 0x6511');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('parses unknown status code as Unknown', () => {
      const error = new Error('Ledger error');
      error.name = 'TransportStatusError';
      (error as Error & { statusCode: number }).statusCode = 0x9999;

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
      expect(result.metadata?.statusCode).toBe(0x9999);
    });
  });

  describe('when error has status code in message only (no TransportStatusError)', () => {
    it('does not parse as Ledger status code and returns Unknown', () => {
      const error = new Error('Ledger error 0x6b0c');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });
  });

  describe('when error message matches patterns', () => {
    it('parses "disconnected" message', () => {
      const error = new Error('The device was disconnected');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses "locked" message', () => {
      const error = new Error('Please unlock your device');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('parses "blind signing" message', () => {
      const error = new Error('Blind signing must be enabled');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses "Only version 4 of typed data signing is supported" message', () => {
      const error = new Error(
        'Ledger: Only version 4 of typed data signing is supported',
      );

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateOnlyV4Supported);
    });

    it('parses "eth app" with "open" message', () => {
      const error = new Error('Please open the Ethereum app on your device');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });

    it('parses "rejected" message', () => {
      const error = new Error('Transaction was rejected');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserRejected);
    });

    it('parses "timeout" message', () => {
      const error = new Error('Connection timed out');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.ConnectionTimeout);
    });

    it('parses "Device unresponsive" timeout message', () => {
      const error = new Error('Device unresponsive');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceUnresponsive);
    });

    it('parses "Device unresponsive during verification" timeout message', () => {
      const error = new Error('Device unresponsive during verification');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceUnresponsive);
    });

    it('parses scan timeout message containing "unlocked" as ConnectionTimeout, not AuthenticationDeviceLocked', () => {
      const error = new Error(
        'Scan timeout: No Ledger devices found. Make sure your Ledger is unlocked and Bluetooth is enabled on the device.',
      );

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.ConnectionTimeout);
    });

    it('parses "bluetooth" with "off" message', () => {
      const error = new Error('Bluetooth is off');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothDisabled);
    });

    it('parses "bluetooth" with "scan" message', () => {
      const error = new Error('Bluetooth scan failed');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothScanFailed);
    });

    it('parses generic "bluetooth" message as connection failed', () => {
      const error = new Error('Bluetooth error occurred');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothConnectionFailed);
    });

    it('parses BleError as bluetooth connection failed', () => {
      const error = new Error('Operation was cancelled');
      error.name = 'BleError';

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothConnectionFailed);
    });

    it('parses message containing "bleerror" as bluetooth connection failed', () => {
      const error = new Error('BleError: Something went wrong');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothConnectionFailed);
    });

    it('parses "bluetooth" with "not authorized" message', () => {
      const error = new Error('Not authorized to use Bluetooth');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.PermissionNearbyDevicesDenied);
    });

    it('parses "contract data" message as blind signing error', () => {
      const error = new Error('Please enable contract data');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses "cancelled" message as user rejected', () => {
      const error = new Error('User cancelled the operation');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserRejected);
    });

    it('parses "connection lost" message as disconnected', () => {
      const error = new Error('Connection lost');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses "launch" eth app message as eth app closed', () => {
      const error = new Error('Please launch the Ethereum app on your device');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });

    it('parses "start" app message as eth app closed', () => {
      const error = new Error('Please start the Ethereum app');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateEthAppClosed);
    });
  });

  describe('Ledger seed-mismatch messages', () => {
    // Messages thrown by @metamask/eth-ledger-bridge-keyring when the
    // connected device's seed doesn't own the requested account.
    it.each([
      'Ledger: Account 0x1234 does not belong to the connected device',
      'Ledger: The signature doesnt match the right address',
      'Ledger: The EIP-7702 authorization signature does not match the right address',
    ])(
      'maps each keyring seed-mismatch message to DeviceUsedElsewhere: %s',
      (message) => {
        const result = parseErrorByType(new Error(message), walletType);

        expect(result.code).toBe(ErrorCode.DeviceUsedElsewhere);
      },
    );

    it('leaves the no-recorded-path message unmapped', () => {
      const error = new Error(
        "Ledger: Account for address '0x1234567890AbCdEf1234567890aBcdef12345678' not found",
      );

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    // Real keyring + fake bridge: the account exists but the device derives a
    // different address for its path, so unlockAccountByAddress rejects.
    const accountAddress: Hex = '0x1234567890AbCdEf1234567890aBcdef12345678';
    const deviceAddress: Hex = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';

    const buildKeyringWithFakeBridge = (): LedgerKeyring => {
      const bridge = {
        getPublicKey: jest.fn().mockResolvedValue({
          // 33-byte compressed key + 32-byte chain code; the ownership check
          // path never parses these, only reads `address`.
          publicKey: `03${'ab'.repeat(32)}`,
          chainCode: 'cd'.repeat(32),
          address: deviceAddress,
        }),
      };

      return new LedgerKeyring({
        bridge: bridge as unknown as LedgerBridge<LedgerBridgeOptions>,
      });
    };

    it("classifies the installed keyring's ownership error", async () => {
      const keyring = buildKeyringWithFakeBridge();
      // Keyring keys accountDetails by EIP-55 checksummed address.
      keyring.accountDetails[getChecksumAddress(accountAddress)] = {
        bip44: false,
        hdPath: "m/44'/60'/0'/0/0",
      };

      const error = await keyring
        .unlockAccountByAddress(accountAddress)
        .catch((caught: Error) => caught);

      expect(error).toBeInstanceOf(Error);
      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceUsedElsewhere);
    });

    it("classifies the installed keyring's no-recorded-path error as Unknown", async () => {
      const keyring = buildKeyringWithFakeBridge();

      const error = await keyring
        .unlockAccountByAddress(accountAddress)
        .catch((caught: Error) => caught);

      expect(error).toBeInstanceOf(Error);
      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });
  });

  describe('when error is a plain string', () => {
    it('returns unknown error with message', () => {
      const result = parseErrorByType('Some error string', walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
      expect(result.message).toBe('Some error string');
    });
  });

  describe('when error is undefined or null', () => {
    it('returns unknown error for undefined', () => {
      const result = parseErrorByType(undefined, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('returns unknown error for null', () => {
      const result = parseErrorByType(null, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });
  });

  describe('when error is an unknown Error', () => {
    it('returns unknown error with original message', () => {
      const error = new Error('Something unexpected happened');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });
  });

  describe('DMK _tag-based error translation', () => {
    it('parses DeviceSessionNotFound _tag as device disconnected', () => {
      const error = {
        _tag: 'DeviceSessionNotFound',
        message: 'Session not found',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses ConnectionOpeningError _tag as bluetooth connection failed', () => {
      const error = {
        _tag: 'ConnectionOpeningError',
        message: 'Failed to open connection',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.BluetoothConnectionFailed);
    });

    it('parses DeviceDisconnectedWhileSendingError _tag as device disconnected', () => {
      const error = {
        _tag: 'DeviceDisconnectedWhileSendingError',
        message: 'Disconnected',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses DeviceLockedError _tag as device locked', () => {
      const error = { _tag: 'DeviceLockedError', message: 'Device is locked' };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('prefers name over _tag when both present', () => {
      const error = {
        name: 'TransportStatusError',
        statusCode: 0x6985,
        _tag: 'Ignored',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserRejected);
    });
  });

  describe('DMK errorCode-based error translation', () => {
    // DMK DeviceExchangeError subclasses carry the device status word in
    // `errorCode` as a 4-hex-digit string WITHOUT the 0x prefix (e.g. '6a80').
    it('parses unrecognized _tag with errorCode 6a80 as blind signing not supported', () => {
      const error = {
        _tag: 'UnmappedSignCommandError',
        errorCode: '6a80',
        message: 'Sign command failed',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses errorCode 6985 with blind signing message as blind signing not supported', () => {
      const error = {
        _tag: 'UnmappedSignCommandError',
        errorCode: '6985',
        message: 'Please enable Blind signing on your device',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses errorCode 6985 with contract data message as blind signing not supported', () => {
      const error = {
        _tag: 'UnmappedSignCommandError',
        errorCode: '6985',
        message: 'Please enable Contract data in the Ethereum app Settings',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceStateBlindSignNotSupported);
    });

    it('parses errorCode 6985 without blind signing context as user rejected', () => {
      const error = {
        _tag: 'UnmappedSignCommandError',
        errorCode: '6985',
        message: 'Sign command failed',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.UserRejected);
    });

    it('parses global errorCode 5515 as device locked', () => {
      const error = {
        _tag: 'GlobalCommandError',
        errorCode: '5515',
        message: 'Device is locked',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });

    it('falls back to Unknown for unmapped errorCode', () => {
      const error = {
        _tag: 'UnmappedSignCommandError',
        errorCode: '9fff',
        message: 'Sign command failed',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.Unknown);
    });

    it('keeps recognized _tag classification over errorCode', () => {
      const error = {
        _tag: 'DeviceLockedError',
        errorCode: '6a80',
        message: 'Device is locked',
      };

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.AuthenticationDeviceLocked);
    });
  });

  describe('DMK message-based error translation', () => {
    it('parses "session not found" message as device disconnected', () => {
      const error = new Error('Device session not found');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses "sessionId is not initialized" message as device disconnected', () => {
      const error = new Error('Instance sessionId is not initialized.');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses "device action ended without completion" as device unresponsive', () => {
      const error = new Error('Ledger device action ended without completion.');

      const result = parseErrorByType(error, walletType);

      expect(result.code).toBe(ErrorCode.DeviceUnresponsive);
    });
  });

  describe('when error is a non-Error object with known Ledger shape', () => {
    it('parses object with disconnect error name', () => {
      const result = parseErrorByType(
        { name: 'DisconnectedDevice' },
        walletType,
      );

      expect(result.code).toBe(ErrorCode.DeviceDisconnected);
    });

    it('parses object with TransportStatusError name and statusCode', () => {
      const result = parseErrorByType(
        { name: 'TransportStatusError', statusCode: 0x6985 },
        walletType,
      );

      expect(result.code).toBe(ErrorCode.UserRejected);
    });
  });

  describe('wallet type is included in error', () => {
    it('includes Ledger wallet type in metadata', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.LedgerDisconnected,
        HardwareWalletType.Ledger,
      );

      expect(result.metadata?.walletType).toBe(HardwareWalletType.Ledger);
    });

    it('includes QR wallet type in metadata', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.LedgerDisconnected,
        HardwareWalletType.Qr,
      );

      expect(result.metadata?.walletType).toBe(HardwareWalletType.Qr);
    });
  });

  describe('recoveryAction is included in error', () => {
    it('includes ACKNOWLEDGE action for user rejection', () => {
      const result = parseErrorByType(
        LedgerCommunicationErrors.UserRefusedConfirmation,
        walletType,
      );

      expect(result.metadata?.recoveryAction).toBe('acknowledge');
    });
  });
});

describe('pattern collision invariant (LOCAL_MESSAGE_PATTERNS vs DMK_MESSAGE_PATTERNS)', () => {
  // First-match-wins: DMK runs before LOCAL, so substring overlap would let
  // DMK shadow LOCAL and misroute legacy/BLE errors. This pins disjointness across SDK bumps.

  interface PatternEntry {
    patterns: readonly string[];
  }
  const flatten = (set: readonly PatternEntry[]): string[] =>
    set.flatMap((entry) => entry.patterns.map((p) => p.toLowerCase()));

  it('LOCAL and DMK pattern substrings are disjoint', () => {
    const localPatterns = flatten(LOCAL_MESSAGE_PATTERNS);
    const dmkPatterns = flatten(DMK_MESSAGE_PATTERNS);

    const violations: string[] = [];
    for (const local of localPatterns) {
      for (const dmk of dmkPatterns) {
        if (dmk.includes(local)) {
          violations.push(
            `local "${local}" is a substring of DMK "${dmk}" — DMK runs first and would shadow local`,
          );
        }
        if (local.includes(dmk)) {
          violations.push(
            `DMK "${dmk}" is a substring of local "${local}" — DMK runs first and would shadow local`,
          );
        }
      }
    }

    // Empty array = no collisions = first-match-wins ordering is safe.
    expect(violations).toEqual([]);
  });
});
