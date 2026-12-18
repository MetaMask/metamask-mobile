import { Hex } from '@metamask/byte-utils';
import { cloneDeep } from 'lodash';
import { RootState } from '../reducers';
import {
  selectContractBalances,
  selectAllTokenBalances,
  selectTokensBalances,
  selectAddressHasTokenBalances,
  selectHasAnyNonZeroTokenBalance,
  selectHasAnyBalance,
  selectSingleTokenBalance,
} from './tokenBalancesController';
import { TokenBalancesControllerState } from '@metamask/assets-controllers';

// `getTokenBalancesControllerTokenBalances` (the AssetsController-derived
// compat selector) has its own dedicated coverage in assets-migration.test.ts.
// Here we mock it to read from the legacy `TokenBalancesController.tokenBalances`
// shape on the mock state so these tests can keep exercising the composition
// logic in `./tokenBalancesController` without needing to hand-construct
// full AssetsController fixtures.
jest.mock('./assets/assets-migration', () => ({
  getTokenBalancesControllerTokenBalances: jest.fn(
    (state: RootState) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (state as any)?.engine?.backgroundState?.TokenBalancesController
        ?.tokenBalances ?? {},
  ),
}));

// Test-only state shape that keeps the legacy `TokenBalancesController` key
// available for the mocked compat selector above, while still being
// assignable to `RootState` wherever the real selectors are invoked.
type MockRootState = RootState & {
  engine: RootState['engine'] & {
    backgroundState: RootState['engine']['backgroundState'] & {
      TokenBalancesController: TokenBalancesControllerState;
    };
  };
};

describe('TokenBalancesController Selectors', () => {
  const mockTokenBalancesControllerState: TokenBalancesControllerState = {
    tokenBalances: {
      '0xAccount1': {
        '0x1': {
          '0xToken1': '0x100',
          '0xToken2': '0x200',
        },
        '0x5': {
          '0xToken3': '0x300',
        },
      },
      '0xAccount2': {
        '0x1': {
          '0xToken1': '0x400',
        },
      },
    },
  };

  const mockRootState: MockRootState = {
    engine: {
      backgroundState: {
        TokenBalancesController: mockTokenBalancesControllerState,
        NetworkController: {
          providerConfig: {
            chainId: '0x1',
          },
        },
        AccountsController: {
          internalAccounts: {
            selectedAccount: 'account1',
            accounts: {
              account1: {
                id: 'account1',
                address: '0xAccount1',
              },
            },
          },
        },
      },
    },
  } as unknown as MockRootState;

  describe('selectContractBalances', () => {
    it('returns token balances for the selected account and chain ID', () => {
      const selectedAccount: Hex = '0xAccount1';
      const chainId: Hex = '0x1';

      const result = selectContractBalances.resultFunc(
        mockTokenBalancesControllerState.tokenBalances,
        selectedAccount,
        chainId,
      );

      expect(result).toEqual({
        '0xToken1': '0x100',
        '0xToken2': '0x200',
      });
    });

    it('returns an empty object if no balances exist for the selected account', () => {
      const selectedAccount: Hex = '0xUnknownAccount';
      const chainId: Hex = '0x1';

      const result = selectContractBalances.resultFunc(
        mockTokenBalancesControllerState.tokenBalances,
        selectedAccount,
        chainId,
      );

      expect(result).toEqual({});
    });

    it('returns an empty object if no balances exist for the selected chain ID', () => {
      const selectedAccount: Hex = '0xAccount1';
      const chainId: Hex = '0xUnknownChain';

      const result = selectContractBalances.resultFunc(
        mockTokenBalancesControllerState.tokenBalances,
        selectedAccount,
        chainId,
      );

      expect(result).toEqual({});
    });

    it('returns an empty object if the selected account is undefined', () => {
      const selectedAccount: Hex | string = '';
      const chainId: Hex = '0x1';

      const result = selectContractBalances.resultFunc(
        mockTokenBalancesControllerState.tokenBalances,
        selectedAccount as `0x${string}`,
        chainId,
      );

      expect(result).toEqual({});
    });
  });

  describe('selectAllTokenBalances', () => {
    it('returns all token balances', () => {
      const result = selectAllTokenBalances(mockRootState);
      expect(result).toEqual(mockTokenBalancesControllerState.tokenBalances);
    });

    it('returns an empty object if tokenBalances is not defined', () => {
      const stateWithoutTokenBalances = {
        ...mockRootState,
        engine: {
          backgroundState: {
            TokenBalancesController: {
              tokenBalances: undefined,
            },
          },
        },
      } as unknown as RootState;

      const result = selectAllTokenBalances(stateWithoutTokenBalances);
      expect(result).toEqual({});
    });
  });

  describe('selectTokensBalances', () => {
    it('returns the same as selectAllTokenBalances', () => {
      const result = selectTokensBalances(mockRootState);
      expect(result).toEqual(mockTokenBalancesControllerState.tokenBalances);
    });
  });

  describe('selectAddressHasTokenBalances', () => {
    const arrange = () => {
      // Deep clone for isolated test
      const mockState: MockRootState = JSON.parse(
        JSON.stringify(mockRootState),
      );
      mockState.settings = { showFiatOnTestnets: true };

      return { mockState };
    };

    it('returns true if the selected account has balance', () => {
      const { mockState } = arrange();
      expect(selectAddressHasTokenBalances(mockState)).toBe(true);
    });

    it('returns false when an account does not have any balance for tokens', () => {
      const { mockState } = arrange();
      // account has no tokens
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances[
        '0xAccount1'
      ] = {};

      expect(selectAddressHasTokenBalances(mockState)).toBe(false);
    });

    it('returns false when account is not found', () => {
      const { mockState } = arrange();
      // account has no tokens
      mockState.engine.backgroundState.AccountsController.internalAccounts.selectedAccount =
        'Account Does Not Exist';

      expect(selectAddressHasTokenBalances(mockState)).toBe(false);
    });

    it('returns true when showing fiat for testnets', () => {
      const { mockState } = arrange();
      // account with testnet balance
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances[
        '0xAccount1'
      ] = {
        '0x5': {
          '0xToken': '0x1337',
        },
      };

      expect(selectAddressHasTokenBalances(mockState)).toBe(true);
    });
  });

  describe('selectHasAnyNonZeroTokenBalance', () => {
    const arrange = () => {
      // Deep clone for isolated test
      const mockState: MockRootState = JSON.parse(
        JSON.stringify(mockRootState),
      );
      mockState.settings = { showFiatOnTestnets: false };

      return { mockState };
    };

    it('returns false when token balances are empty', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances =
        {};

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(false);
    });

    it('returns false when token balances are undefined', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances =
        undefined as unknown as TokenBalancesControllerState['tokenBalances'];

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(false);
    });

    it('returns false when every balance across accounts is 0x0', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances = {
        '0xAccount1': {
          '0x1': {
            '0xToken1': '0x0',
          },
        },
        '0xAccount2': {
          '0x1': {
            '0xToken1': '0x0',
          },
        },
      };

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(false);
    });

    it('returns true when one account has a non-zero balance on a non-testnet chain', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances = {
        '0xAccount1': {
          '0x1': {
            '0xToken1': '0x100',
          },
        },
      };

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(true);
    });

    it('returns true when a non-selected account has a non-zero balance', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.AccountsController.internalAccounts.selectedAccount =
        'account1';
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances = {
        '0xAccount1': {
          '0x1': {
            '0xToken1': '0x0',
          },
        },
        '0xAccount2': {
          '0x1': {
            '0xToken1': '0x500',
          },
        },
      };

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(true);
    });

    it('returns false for a testnet-only non-zero balance when not showing fiat on testnets', () => {
      const { mockState } = arrange();
      mockState.settings = { showFiatOnTestnets: false };
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances = {
        '0xAccount1': {
          '0x5': {
            '0xToken1': '0x1337',
          },
        },
      };

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(false);
    });

    it('returns true for a testnet-only non-zero balance when showing fiat on testnets', () => {
      const { mockState } = arrange();
      mockState.settings = { showFiatOnTestnets: true };
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances = {
        '0xAccount1': {
          '0x5': {
            '0xToken1': '0x1337',
          },
        },
      };

      expect(selectHasAnyNonZeroTokenBalance(mockState)).toBe(true);
    });
  });

  describe('selectHasAnyBalance', () => {
    const arrange = () => {
      const mockState = cloneDeep(mockRootState);
      return { mockState };
    };

    it('returns true when there any balances', () => {
      const { mockState } = arrange();
      const result = selectHasAnyBalance(mockState);
      expect(result).toBe(true);
    });

    it('returns false when there are not any balances', () => {
      const { mockState } = arrange();
      mockState.engine.backgroundState.TokenBalancesController.tokenBalances =
        {};
      const result = selectHasAnyBalance(mockState);
      expect(result).toBe(false);
    });
  });

  describe('selectSingleTokenBalance', () => {
    const arrange = () => {
      const mockState = cloneDeep(mockRootState);
      return { mockState };
    };

    it('returns single token balance object for valid input parameters', () => {
      const { mockState } = arrange();
      const result = selectSingleTokenBalance(
        mockState,
        '0xAccount1',
        '0x1',
        '0xToken1',
      );
      expect(result).toStrictEqual({ '0xToken1': '0x100' });
    });

    it('returns an empty object when passing invalid input parameters', () => {
      const { mockState } = arrange();
      const actAssert = (
        override: (mockParams: {
          account: Hex;
          chain: Hex;
          token: Hex;
        }) => void,
      ) => {
        const params = {
          account: '0xAccount1',
          chain: '0x1',
          token: '0xToken1',
        } as const;

        override(params);

        expect(
          selectSingleTokenBalance(
            mockState,
            params.account,
            params.chain,
            params.token,
          ),
        ).toStrictEqual({});
      };

      actAssert((params) => (params.account = '0xMissingAccount'));
      actAssert((params) => (params.chain = '0xMissingChain'));
      actAssert((params) => (params.token = '0xMissingToken'));
    });

    it('memoizes selector parameters', () => {
      const { mockState } = arrange();
      const result1 = selectSingleTokenBalance(
        mockState,
        '0xAccount1',
        '0x1',
        '0xToken1',
      );
      const result2 = selectSingleTokenBalance(
        mockState,
        '0xAccount1',
        '0x1',
        '0xToken2',
      );
      const result3 = selectSingleTokenBalance(
        mockState,
        '0xAccount1',
        '0x1',
        '0xToken1',
      );
      const result4 = selectSingleTokenBalance(
        mockState,
        '0xAccount1',
        '0x1',
        '0xToken2',
      );

      // Assert - selectors with same parameters are same reference
      expect(result1).toBe(result3);
      expect(result2).toBe(result4);
    });
  });
});
