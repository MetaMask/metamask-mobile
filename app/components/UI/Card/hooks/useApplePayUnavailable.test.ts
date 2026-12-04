import { act } from '@testing-library/react-native';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import {
  initialState as cardInitialState,
  setApplePayUnavailablePreview,
} from '../../../../core/redux/slices/card';
import { useApplePayUnavailable } from './useApplePayUnavailable';

const stateWithCardCountry = (
  country: string | null,
  countries?: string[],
) => ({
  card: cardInitialState,
  engine: {
    backgroundState: {
      CardController: {
        selectedCountry: country,
      },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          ...(countries ? { cardApplePayUnavailableCountries: countries } : {}),
        },
      },
    },
  },
});

describe('useApplePayUnavailable', () => {
  it('is false without a remote list or a preview, the shipped default', () => {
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

  it('is true when the developer preview forces the unavailable state', () => {
    const { store, result } = renderHookWithProvider(
      () => useApplePayUnavailable(),
      { state: stateWithCardCountry('US') },
    );

    expect(result.current).toBe(false);

    act(() => {
      store.dispatch(setApplePayUnavailablePreview(true));
    });

    expect(result.current).toBe(true);
  });
});
