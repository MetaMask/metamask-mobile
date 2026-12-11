import { PERPS_ERROR_CODES } from '@metamask/perps-controller';
import { renderHook } from '@testing-library/react-native';

import { strings } from '../../../../../../locales/i18n';
import { AlertKeys } from '../../constants/alerts';
import { Severity } from '../../types/alerts';
import { useLighterAccountLookupState } from '../transactions/useSyncPerpsLighterTransactionType';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useLighterAccountLookupAlert } from './useLighterAccountLookupAlert';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../transactions/useSyncPerpsLighterTransactionType', () => ({
  useLighterAccountLookupState: jest.fn(),
}));

describe('useLighterAccountLookupAlert', () => {
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );
  const mockUseLighterAccountLookupState = jest.mocked(
    useLighterAccountLookupState,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    mockUseTransactionMetadataRequest.mockReturnValue({ id: 'tx-1' } as never);
    mockUseLighterAccountLookupState.mockReturnValue({
      error: undefined,
      isPending: false,
    });
  });

  it('returns no alerts when lookup is idle', () => {
    const { result } = renderHook(() => useLighterAccountLookupAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns a blocking info alert while lookup is pending', () => {
    mockUseLighterAccountLookupState.mockReturnValue({
      error: undefined,
      isPending: true,
    });

    const { result } = renderHook(() => useLighterAccountLookupAlert());

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        message: strings('alert_system.lighter_account_lookup_pending.message'),
        severity: Severity.Info,
      },
    ]);
  });

  it('returns a provider-unavailable danger alert on PROVIDER_NOT_FOUND', () => {
    mockUseLighterAccountLookupState.mockReturnValue({
      error: new Error(PERPS_ERROR_CODES.PROVIDER_NOT_FOUND),
      isPending: false,
    });

    const { result } = renderHook(() => useLighterAccountLookupAlert());

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: strings('perps.errors.providerNotAvailable', {
          providerId: 'Lighter',
        }),
        severity: Severity.Danger,
      },
    ]);
  });

  it('returns a generic danger alert for unexpected lookup errors', () => {
    mockUseLighterAccountLookupState.mockReturnValue({
      error: new Error('network down'),
      isPending: false,
    });

    const { result } = renderHook(() => useLighterAccountLookupAlert());

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: strings('alert_system.lighter_account_lookup_failed.message'),
        severity: Severity.Danger,
      },
    ]);
  });
});
