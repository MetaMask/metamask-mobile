import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { initialState as cardInitialState } from '../../../../core/redux/slices/card';
import { useApplePayUnavailable } from './useApplePayUnavailable';

const stateWithCardCountry = (country: string | null, flag?: unknown) => ({
  card: cardInitialState,
  engine: {
    backgroundState: {
      CardController: {
        selectedCountry: country,
      },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          ...(flag !== undefined
            ? { cardApplePayUnavailableCountries: flag }
            : {}),
        },
      },
    },
  },
});

describe('useApplePayUnavailable', () => {
  describe('with a wallet provisioning country', () => {
    it('matches the provisioning country even when it differs from the selected country', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable('TH'),
        {
          state: stateWithCardCountry('US', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('keeps Apple Pay available when the provisioning country is not on the remote list, even if the selected country is', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable('US'),
        {
          state: stateWithCardCountry('TH', ['TH']),
        },
      );

      expect(result.current).toBe(false);
    });

    it('matches the provisioning country case-insensitively', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable('th'),
        {
          state: stateWithCardCountry('US', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('falls back to the selected country when the provisioning country is null', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(null),
        {
          state: stateWithCardCountry('TH', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('falls back to the selected country when the provisioning country is an empty string', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(''),
        {
          state: stateWithCardCountry('TH', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('is false without the remote list, the shipped default, whatever country is passed', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable('TH'),
        {
          state: stateWithCardCountry('TH'),
        },
      );

      expect(result.current).toBe(false);
    });
  });

  describe('without a wallet provisioning country', () => {
    it('falls back to the selected card country', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry('TH', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('is false when the card country is not on the remote list', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry('US', ['TH']),
        },
      );

      expect(result.current).toBe(false);
    });

    it('matches the selected card country case-insensitively', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry('th', ['TH']),
        },
      );

      expect(result.current).toBe(true);
    });

    it('is false before a card country has been selected', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry(null, ['TH']),
        },
      );

      expect(result.current).toBe(false);
    });

    it('is false when the remote list is malformed', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry('TH', 'TH'),
        },
      );

      expect(result.current).toBe(false);
    });

    it('is false when the remote list holds non-string entries', () => {
      const { result } = renderHookWithProvider(
        () => useApplePayUnavailable(),
        {
          state: stateWithCardCountry('TH', [42]),
        },
      );

      expect(result.current).toBe(false);
    });
  });
});
