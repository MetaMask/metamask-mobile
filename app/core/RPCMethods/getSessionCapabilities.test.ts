import { getCapabilities } from '@metamask/eip-5792-middleware';
import {
  buildGetCapabilitiesHooks,
  sessionCapabilities,
} from './getSessionCapabilities';
import Engine from '../Engine';
import { store } from '../../store';
import { selectSmartTransactionsEnabled } from '../../selectors/smartTransactionsController';
import { isRelaySupported } from '../../util/transactions/transaction-relay';

jest.mock('@metamask/eip-5792-middleware', () => ({
  getCapabilities: jest.fn(),
}));

jest.mock('@metamask/bridge-controller', () => ({
  ALLOWED_BRIDGE_CHAIN_IDS: ['0x1'],
}));

jest.mock('../../selectors/smartTransactionsController', () => ({
  selectSmartTransactionsEnabled: jest.fn(),
}));

jest.mock('../../util/transactions/transaction-relay', () => ({
  isRelaySupported: jest.fn(),
}));

jest.mock('../../store', () => ({
  store: {
    getState: jest.fn(() => ({ engine: { backgroundState: {} } })),
  },
}));

jest.mock('../Engine', () => ({
  controllerMessenger: {},
  context: {
    PreferencesController: {
      state: {
        dismissSmartAccountSuggestionEnabled: false,
      },
    },
    TransactionController: {
      isAtomicBatchSupported: jest.fn(),
    },
    AccountsController: {
      getSelectedAccount: jest.fn(() => ({
        address: '0x1234567890123456789012345678901234567890',
      })),
    },
  },
}));

const mockGetCapabilities = jest.mocked(getCapabilities);
const mockSelectSmartTransactionsEnabled = jest.mocked(
  selectSmartTransactionsEnabled,
);
const SELECTED_ADDRESS = '0x1234567890123456789012345678901234567890';

describe('getSessionCapabilities', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Engine.context.PreferencesController.state.dismissSmartAccountSuggestionEnabled = false;
  });

  describe('buildGetCapabilitiesHooks', () => {
    it('wires getDismissSmartAccountSuggestionEnabled to the PreferencesController state', () => {
      const hooks = buildGetCapabilitiesHooks();

      Engine.context.PreferencesController.state.dismissSmartAccountSuggestionEnabled = true;
      expect(hooks.getDismissSmartAccountSuggestionEnabled()).toBe(true);

      Engine.context.PreferencesController.state.dismissSmartAccountSuggestionEnabled = false;
      expect(hooks.getDismissSmartAccountSuggestionEnabled()).toBe(false);
    });

    it('wires getIsSmartTransaction to the smart transactions selector', () => {
      mockSelectSmartTransactionsEnabled.mockReturnValue(true);

      const hooks = buildGetCapabilitiesHooks();
      const result = hooks.getIsSmartTransaction('0x1');

      expect(result).toBe(true);
      expect(mockSelectSmartTransactionsEnabled).toHaveBeenCalledWith(
        store.getState(),
        '0x1',
      );
    });

    it('wires isRelaySupported to the transaction-relay helper', () => {
      const hooks = buildGetCapabilitiesHooks();

      expect(hooks.isRelaySupported).toBe(isRelaySupported);
    });

    it('wires isAtomicBatchSupported to the TransactionController', async () => {
      const isAtomicBatchSupported = jest
        .mocked(Engine.context.TransactionController.isAtomicBatchSupported)
        .mockResolvedValue([]);

      const hooks = buildGetCapabilitiesHooks();
      await hooks.isAtomicBatchSupported({
        address: SELECTED_ADDRESS,
        chainIds: ['0x1'],
      });

      expect(isAtomicBatchSupported).toHaveBeenCalledWith({
        address: SELECTED_ADDRESS,
        chainIds: ['0x1'],
      });
    });

    it('maps the TransactionController result in getSendBundleSupportedChains', async () => {
      jest
        .mocked(Engine.context.TransactionController.isAtomicBatchSupported)
        .mockResolvedValue([
          { chainId: '0x1', isSupported: true },
          { chainId: '0x2', isSupported: false },
        ] as never);

      const hooks = buildGetCapabilitiesHooks();
      const result = await hooks.getSendBundleSupportedChains(['0x1', '0x2']);

      expect(
        Engine.context.TransactionController.isAtomicBatchSupported,
      ).toHaveBeenCalledWith({
        address: SELECTED_ADDRESS,
        chainIds: ['0x1', '0x2'],
      });
      expect(result).toStrictEqual({ '0x1': true, '0x2': false });
    });

    it('wires isAuxiliaryFundsSupported to ALLOWED_BRIDGE_CHAIN_IDS', () => {
      const hooks = buildGetCapabilitiesHooks();

      expect(hooks.isAuxiliaryFundsSupported('0x1')).toBe(true);
      expect(hooks.isAuxiliaryFundsSupported('0x2')).toBe(false);
    });

    it('uses the target address for getSendBundleSupportedChains when provided', async () => {
      const targetAddress = '0xAbcDef0123456789012345678901234567890123';
      jest
        .mocked(Engine.context.TransactionController.isAtomicBatchSupported)
        .mockResolvedValue([]);

      const hooks = buildGetCapabilitiesHooks(targetAddress);
      await hooks.getSendBundleSupportedChains(['0x1']);

      expect(
        Engine.context.TransactionController.isAtomicBatchSupported,
      ).toHaveBeenCalledWith({
        address: targetAddress,
        chainIds: ['0x1'],
      });
    });
  });

  describe('sessionCapabilities', () => {
    it('computes capabilities for the address and chains in the background', async () => {
      mockGetCapabilities.mockResolvedValue({
        '0x1': { atomic: { status: 'supported' } },
      });

      await expect(
        sessionCapabilities.getCapabilities({
          address: SELECTED_ADDRESS,
          chainIds: ['0x1'],
        }),
      ).rejects.toThrow('Session capabilities are not ready yet');

      expect(mockGetCapabilities).toHaveBeenCalledWith(
        expect.any(Object),
        Engine.controllerMessenger,
        SELECTED_ADDRESS,
        ['0x1'],
      );
    });

    it('resolves to no capabilities without computing when no chains are permitted', async () => {
      const result = await sessionCapabilities.getCapabilities({
        address: SELECTED_ADDRESS,
        chainIds: [],
      });

      expect(result).toStrictEqual({});
      expect(mockGetCapabilities).not.toHaveBeenCalled();
    });
  });
});
