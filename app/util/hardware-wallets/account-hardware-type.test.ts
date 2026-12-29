import { KeyringTypes } from '@metamask/keyring-controller';
import {
  getAccountHardwareType,
  type HardwareTypeLookupMessenger,
} from './account-hardware-type';

describe('getAccountHardwareType', () => {
  const buildMessenger = (call = jest.fn()): HardwareTypeLookupMessenger => ({
    call,
  });

  it.each<[KeyringTypes, string]>([
    [KeyringTypes.ledger, 'Ledger'],
    [KeyringTypes.trezor, 'Trezor'],
    [KeyringTypes.oneKey, 'OneKey'],
    [KeyringTypes.lattice, 'Lattice'],
    [KeyringTypes.qr, 'QR Hardware'],
  ])('maps %s keyring to %s case-insensitively', (keyringType, expected) => {
    const call = jest.fn().mockReturnValue({
      keyrings: [
        { type: KeyringTypes.hd, accounts: ['0x111'] },
        { type: keyringType, accounts: ['0xabc'] },
      ],
    });
    const messenger = buildMessenger(call);

    const result = getAccountHardwareType(messenger, '0xABC');

    expect(call).toHaveBeenCalledWith('KeyringController:getState');
    expect(result).toBe(expected);
  });

  it.each<[string, unknown]>([
    [
      'HD keyring',
      { keyrings: [{ type: KeyringTypes.hd, accounts: ['0xabc'] }] },
    ],
    [
      'Simple Key Pair keyring',
      { keyrings: [{ type: KeyringTypes.simple, accounts: ['0xabc'] }] },
    ],
    [
      'Snap keyring',
      { keyrings: [{ type: KeyringTypes.snap, accounts: ['0xabc'] }] },
    ],
    [
      'Money keyring',
      { keyrings: [{ type: KeyringTypes.money, accounts: ['0xabc'] }] },
    ],
    [
      'MPC Money keyring',
      { keyrings: [{ type: KeyringTypes.mpcMoney, accounts: ['0xabc'] }] },
    ],
    [
      'unknown keyring',
      { keyrings: [{ type: 'Unknown Keyring', accounts: ['0xabc'] }] },
    ],
    [
      'unmatched address',
      { keyrings: [{ type: KeyringTypes.ledger, accounts: ['0xdef'] }] },
    ],
    ['empty keyrings array', { keyrings: [] }],
    ['missing keyrings field', {}],
    ['null state', null],
    ['undefined state', undefined],
  ])('returns undefined for %s', (_label, state) => {
    const messenger = buildMessenger(jest.fn().mockReturnValue(state));

    expect(getAccountHardwareType(messenger, '0xabc')).toBeUndefined();
  });

  it.each<[string, string | undefined]>([
    ['undefined', undefined],
    ['empty string', ''],
  ])(
    'returns undefined without calling messenger when address is %s',
    (_label, address) => {
      const call = jest.fn();
      const messenger = buildMessenger(call);

      expect(getAccountHardwareType(messenger, address)).toBeUndefined();
      expect(call).not.toHaveBeenCalled();
    },
  );

  it('returns undefined when keyring state lookup throws', () => {
    const messenger = buildMessenger(
      jest.fn().mockImplementation(() => {
        throw new Error('keyring down');
      }),
    );

    expect(getAccountHardwareType(messenger, '0xabc')).toBeUndefined();
  });
});
