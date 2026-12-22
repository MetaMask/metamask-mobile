import { RootState } from '../reducers';
import {
  selectIpfsGateway,
  selectUseNftDetection,
  selectShowMultiRpcModal,
  selectUseTokenDetection,
  selectDisplayNftMedia,
  selectUseSafeChainsListValidation,
  selectTokenSortConfig,
  selectTokenNetworkFilter,
  selectIsMultiAccountBalancesEnabled,
  selectShowTestNetworks,
  selectIsIpfsGatewayEnabled,
  selectIsSecurityAlertsEnabled,
  selectSmartTransactionsOptInStatus,
  selectUseTransactionSimulations,
  selectPrivacyMode,
  selectIsTokenNetworkFilterEqualCurrentNetwork,
  normalizeLanguageCode,
  selectCurrentLocale,
  selectPreferencesLocale,
  selectUserLanguage,
} from './preferencesController';

describe('Preferences Selectors', () => {
  const mockPreferencesState = {
    ipfsGateway: 'https://ipfs.io',
    useNftDetection: true,
    showMultiRpcModal: false,
    useTokenDetection: true,
    displayNftMedia: false,
    useSafeChainsListValidation: true,
    tokenSortConfig: { sortBy: 'name' },
    tokenNetworkFilter: { '0x1': true },
    isMultiAccountBalancesEnabled: true,
    showTestNetworks: true,
    isIpfsGatewayEnabled: false,
    securityAlertsEnabled: true,
    smartTransactionsOptInStatus: 'enabled',
    useTransactionSimulations: true,
    privacyMode: false,
  };

  const mockRootState: RootState = {
    engine: {
      backgroundState: {
        PreferencesController: mockPreferencesState,
      },
    },
  } as unknown as RootState;

  describe('selectIpfsGateway', () => {
    it('returns the IPFS Gateway URL', () => {
      expect(selectIpfsGateway(mockRootState)).toBe('https://ipfs.io');
    });
  });

  describe('selectUseNftDetection', () => {
    it('returns the NFT detection flag', () => {
      expect(selectUseNftDetection(mockRootState)).toBe(true);
    });
  });

  describe('selectShowMultiRpcModal', () => {
    it('returns the multi-RPC modal visibility flag', () => {
      expect(selectShowMultiRpcModal(mockRootState)).toBe(false);
    });
  });

  describe('selectUseTokenDetection', () => {
    it('returns the token detection flag', () => {
      expect(selectUseTokenDetection(mockRootState)).toBe(true);
    });
  });

  describe('selectDisplayNftMedia', () => {
    it('returns the display NFT media flag', () => {
      expect(selectDisplayNftMedia(mockRootState)).toBe(false);
    });
  });

  describe('selectUseSafeChainsListValidation', () => {
    it('returns the safe chains list validation flag', () => {
      expect(selectUseSafeChainsListValidation(mockRootState)).toBe(true);
    });
  });

  describe('selectTokenSortConfig', () => {
    it('returns the token sort configuration', () => {
      expect(selectTokenSortConfig(mockRootState)).toStrictEqual({
        sortBy: 'name',
      });
    });
  });

  describe('selectTokenNetworkFilter', () => {
    it('returns the token network filter', () => {
      expect(selectTokenNetworkFilter(mockRootState)).toStrictEqual({
        '0x1': true,
      });
    });
  });

  describe('selectIsMultiAccountBalancesEnabled', () => {
    it('returns the multi-account balances enabled flag', () => {
      expect(selectIsMultiAccountBalancesEnabled(mockRootState)).toBe(true);
    });
  });

  describe('selectShowTestNetworks', () => {
    it('returns the show test networks flag', () => {
      expect(selectShowTestNetworks(mockRootState)).toBe(true);
    });
  });

  describe('selectIsIpfsGatewayEnabled', () => {
    it('returns the IPFS gateway enabled flag', () => {
      expect(selectIsIpfsGatewayEnabled(mockRootState)).toBe(false);
    });
  });

  describe('selectIsSecurityAlertsEnabled', () => {
    it('returns the security alerts enabled flag', () => {
      expect(selectIsSecurityAlertsEnabled(mockRootState)).toBe(true);
    });
  });

  describe('selectSmartTransactionsOptInStatus', () => {
    it('returns the smart transactions opt-in status', () => {
      expect(selectSmartTransactionsOptInStatus(mockRootState)).toBe('enabled');
    });
  });

  describe('selectUseTransactionSimulations', () => {
    it('returns the transaction simulations flag', () => {
      expect(selectUseTransactionSimulations(mockRootState)).toBe(true);
    });
  });

  describe('selectPrivacyMode', () => {
    it('returns the privacy mode flag', () => {
      expect(selectPrivacyMode(mockRootState)).toBe(false);
    });
  });

  describe('selectIsTokenNetworkFilterEqualCurrentNetwork', () => {
    it('returns true when tokenNetworkFilter matches the current network chainId', () => {
      const result =
        selectIsTokenNetworkFilterEqualCurrentNetwork(mockRootState);

      expect(result).toBe(true);
    });

    it('returns false when tokenNetworkFilter does not match the current network chainId', () => {
      const result = selectIsTokenNetworkFilterEqualCurrentNetwork({
        engine: {
          backgroundState: {
            PreferencesController: {
              ...mockPreferencesState,
              tokenNetworkFilter: {},
            },
          },
        },
      } as unknown as RootState);

      expect(result).toBe(false);
    });
  });

  describe('normalizeLanguageCode', () => {
    it.each([
      ['en', 'en'],
      ['en_US', 'en'],
      ['en-GB', 'en'],
      ['pt-BR', 'pt'],
      ['FR', 'fr'],
      ['zh-Hans-CN', 'zh'],
      ['  es_419  ', 'es'],
    ])('normalizes %s to %s', (input, expected) => {
      expect(normalizeLanguageCode(input)).toBe(expected);
    });

    it.each([null, undefined, '', '   ', '123', 'english', 'x'])(
      'returns null for invalid locale %p',
      (input) => {
        expect(normalizeLanguageCode(input)).toBeNull();
      },
    );
  });

  describe('selectPreferencesLocale, selectCurrentLocale and selectUserLanguage', () => {
    it('reads currentLocale from PreferencesController', () => {
      const state = {
        engine: {
          backgroundState: {
            PreferencesController: {
              ...mockPreferencesState,
              currentLocale: 'pt-BR',
            },
          },
        },
      } as unknown as RootState;

      expect(selectPreferencesLocale(state)).toBe('pt-BR');
      expect(selectCurrentLocale(state)).toBe('pt-BR');
      expect(selectUserLanguage(state)).toBe('pt');
    });

    it('reads nested preferences.currentLocale when the top-level locale is unset', () => {
      const state = {
        engine: {
          backgroundState: {
            PreferencesController: {
              ...mockPreferencesState,
              preferences: { currentLocale: 'en_US' },
            },
          },
        },
      } as unknown as RootState;

      expect(selectPreferencesLocale(state)).toBe('en_US');
      expect(selectCurrentLocale(state)).toBe('en_US');
      expect(selectUserLanguage(state)).toBe('en');
    });

    it('returns undefined from selectPreferencesLocale when no locale is stored', () => {
      expect(selectPreferencesLocale(mockRootState)).toBeUndefined();
    });

    it('falls back to en when PreferencesController has no valid locale', () => {
      const state = {
        engine: {
          backgroundState: {
            PreferencesController: {
              ...mockPreferencesState,
              currentLocale: 'invalid-locale',
            },
          },
        },
      } as unknown as RootState;

      expect(selectPreferencesLocale(state)).toBe('invalid-locale');
      expect(selectUserLanguage(state)).toBe('en');
    });
  });
});
