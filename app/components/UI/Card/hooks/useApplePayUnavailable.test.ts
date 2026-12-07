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
  it('is false without the remote list, the shipped default', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry('TH'),
    });

    expect(result.current).toBe(false);
  });

  it('is false when the card country is not on the remote list', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry('US', ['TH']),
    });

    expect(result.current).toBe(false);
  });

  it('matches the card country case-insensitively', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry('th', ['TH']),
    });

    expect(result.current).toBe(true);
  });

  it('is false before a card country has been selected', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry(null, ['TH']),
    });

    expect(result.current).toBe(false);
  });

  it('is false when the remote list is malformed', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry('TH', 'TH'),
    });

    expect(result.current).toBe(false);
  });

  it('is false when the remote list holds non-string entries', () => {
    const { result } = renderHookWithProvider(() => useApplePayUnavailable(), {
      state: stateWithCardCountry('TH', [42]),
    });

    expect(result.current).toBe(false);
  });
});
