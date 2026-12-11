import { evmAccountAddress } from '../_mocks_/initialState';
import React from 'react';
import { waitFor } from '@testing-library/react-native';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { createBridgeTestState } from '../testUtils';
import { useRecipientInitialization } from './useRecipientInitialization';
import { useDestinationAccounts } from './useDestinationAccounts';
import type { BridgeToken } from '../types';

jest.mock('./useDestinationAccounts', () => ({
  useDestinationAccounts: jest.fn(),
}));

const mockUseDestinationAccounts = jest.mocked(useDestinationAccounts);

const INTERNAL_EVM_ADDRESS = '0x1234567890123456789012345678901234567890';
const EXTERNAL_EVM_ADDRESS = '0x9999999999999999999999999999999999999999';
const EXTERNAL_SOLANA_ADDRESS = '11111111111111111111111111111111';
const EXTERNAL_TRON_ADDRESS = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';

const evmDestinationAccount = {
  id: 'evm-account-1',
  address: INTERNAL_EVM_ADDRESS,
  caipAccountId: `eip155:1:${INTERNAL_EVM_ADDRESS}`,
};

const evmDestToken: BridgeToken = {
  address: '0x0000000000000000000000000000000000000000',
  symbol: 'ETH',
  decimals: 18,
  chainId: '0x1',
  name: 'Ethereum',
};

const tronDestToken: BridgeToken = {
  address: 'tron:728126428/slip44:195',
  symbol: 'TRX',
  decimals: 6,
  chainId: 'tron:728126428',
  name: 'Tron',
};

const renderRecipientInitializationHook = (
  state: ReturnType<typeof createBridgeTestState>,
) =>
  renderHookWithProvider(
    () => {
      const hasInitializedRecipient = React.useRef(false);
      useRecipientInitialization(hasInitializedRecipient);
      return hasInitializedRecipient.current;
    },
    { state },
  );

describe('useRecipientInitialization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDestinationAccounts.mockReturnValue({
      destinationAccounts: [evmDestinationAccount],
    } as ReturnType<typeof useDestinationAccounts>);
  });

  it('preserves an external EVM destination address', async () => {
    const state = createBridgeTestState({
      bridgeReducerOverrides: {
        destToken: evmDestToken,
        destAddress: EXTERNAL_EVM_ADDRESS,
      },
    });

    const { store } = renderRecipientInitializationHook(state);

    await waitFor(() => {
      expect(store.getState().bridge.destAddress).toBe(EXTERNAL_EVM_ADDRESS);
    });
  });

  it('reinitializes to an internal destination account when external address is incompatible with destination chain', async () => {
    const state = createBridgeTestState({
      bridgeReducerOverrides: {
        destToken: evmDestToken,
        destAddress: EXTERNAL_SOLANA_ADDRESS,
      },
    });

    const { store } = renderRecipientInitializationHook(state);

    await waitFor(() => {
      expect(store.getState().bridge.destAddress).toBe(INTERNAL_EVM_ADDRESS);
    });
  });

  it('initializes destination address when it is missing', async () => {
    const state = createBridgeTestState({
      bridgeReducerOverrides: {
        destToken: evmDestToken,
        destAddress: undefined,
      },
    });

    const { store } = renderRecipientInitializationHook(state);

    await waitFor(() => {
      expect(store.getState().bridge.destAddress).toBe(INTERNAL_EVM_ADDRESS);
    });
  });

  describe('when no account supports the destination chain', () => {
    beforeEach(() => {
      mockUseDestinationAccounts.mockReturnValue({ destinationAccounts: [] });
    });

    it('clears an external destination address that is incompatible with the destination chain', async () => {
      const state = createBridgeTestState({
        bridgeReducerOverrides: {
          destToken: tronDestToken,
          destAddress: EXTERNAL_SOLANA_ADDRESS,
        },
      });

      const { store } = renderRecipientInitializationHook(state);

      await waitFor(() => {
        expect(store.getState().bridge.destAddress).toBeUndefined();
      });
    });

    it('clears an internal destination address that does not support the destination chain', async () => {
      const state = createBridgeTestState({
        bridgeReducerOverrides: {
          destToken: tronDestToken,
          destAddress: evmAccountAddress,
        },
      });

      const { store } = renderRecipientInitializationHook(state);

      await waitFor(() => {
        expect(store.getState().bridge.destAddress).toBeUndefined();
      });
    });

    it('preserves an external destination address that is compatible with the destination chain', () => {
      const state = createBridgeTestState({
        bridgeReducerOverrides: {
          destToken: tronDestToken,
          destAddress: EXTERNAL_TRON_ADDRESS,
        },
      });

      const { store } = renderRecipientInitializationHook(state);

      expect(store.getState().bridge.destAddress).toBe(EXTERNAL_TRON_ADDRESS);
    });

    it('preserves the destination address when no destination token is selected', () => {
      const state = createBridgeTestState({
        bridgeReducerOverrides: {
          destToken: undefined,
          destAddress: EXTERNAL_SOLANA_ADDRESS,
        },
      });

      const { store } = renderRecipientInitializationHook(state);

      expect(store.getState().bridge.destAddress).toBe(EXTERNAL_SOLANA_ADDRESS);
    });
  });
});
