import {
  InitializationState,
  PERPS_ERROR_CODES,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';

import { strings } from '../../../../../../locales/i18n';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Severity } from '../../types/alerts';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useLighterAccountLookupAlert } from './useLighterAccountLookupAlert';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../../context/confirmation-context');

const ADDRESS_MOCK = '0x1111111111111111111111111111111111111111';

function runHook({
  exchangeAccountStatuses = {},
  initializationState = InitializationState.Initialized,
  selectedAddress = ADDRESS_MOCK,
}: {
  exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
  initializationState?: InitializationState;
  selectedAddress?: string;
} = {}) {
  return renderHookWithProvider(() => useLighterAccountLookupAlert(), {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          AccountsController: {
            ...backgroundState.AccountsController,
            internalAccounts: {
              selectedAccount: 'acc-1',
              accounts: {
                'acc-1': {
                  address: selectedAddress,
                  id: 'acc-1',
                  metadata: {
                    name: 'Account 1',
                    keyring: { type: 'HD Key Tree' },
                  },
                  options: {},
                  methods: [],
                  type: 'eip155:eoa',
                },
              },
            },
          },
          PerpsController: {
            ...backgroundState.PerpsController,
            exchangeAccountStatuses,
            initializationState,
          },
        },
      },
    },
  });
}

describe('useLighterAccountLookupAlert', () => {
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );
  const mockUseConfirmationContext = jest.mocked(useConfirmationContext);

  function mockContext(
    overrides: Partial<ReturnType<typeof useConfirmationContext>> = {},
  ) {
    const actual = jest.requireActual<
      typeof import('../../context/confirmation-context')
    >('../../context/confirmation-context');
    function useMockContext() {
      return { ...actual.useConfirmationContext(), ...overrides };
    }
    mockUseConfirmationContext.mockImplementation(useMockContext);
  }

  beforeEach(() => {
    jest.resetAllMocks();
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'tx-1',
      txParams: { from: ADDRESS_MOCK },
      type: TransactionType.perpsDeposit,
    } as never);
    mockContext();
  });

  it('returns no alerts when lookup is idle', () => {
    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  it('returns a blocking info alert while exchangeAccountStatuses.lighter is loading', () => {
    mockContext({
      lighterProviderSync: {
        isSwitchingToLighter: true,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook({
      exchangeAccountStatuses: {
        lighter: { accountAddress: ADDRESS_MOCK, status: 'loading' },
      },
    });

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        message: strings('alert_system.lighter_account_lookup_pending.message'),
        severity: Severity.Info,
      },
    ]);
  });

  it('returns a provider-unavailable danger alert when exchangeAccountStatuses.lighter errors with PROVIDER_NOT_FOUND', () => {
    mockContext({
      lighterProviderSync: {
        isSwitchingToLighter: true,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook({
      exchangeAccountStatuses: {
        lighter: {
          accountAddress: ADDRESS_MOCK,
          error: PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
          status: 'error',
        },
      },
    });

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

  it('returns a generic danger alert for unexpected sync errors', () => {
    mockContext({
      lighterProviderSync: {
        error: new Error('network down'),
        isSwitchingToLighter: true,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook();

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: strings('alert_system.lighter_account_lookup_failed.message'),
        severity: Severity.Danger,
      },
    ]);
  });

  it('returns a blocking danger alert when Lighter deposit amount validation fails', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'tx-1',
      txParams: { from: ADDRESS_MOCK },
      type: TransactionType.perpsLighterDeposit,
    } as never);
    mockContext({
      lighterDepositError: {
        errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook();

    expect(result.current).toStrictEqual([
      {
        field: RowAlertKey.Amount,
        isBlocking: true,
        key: AlertKeys.PerpsDepositMinimum,
        message: strings('perps.errors.depositValidation.amountInvalid'),
        severity: Severity.Danger,
      },
    ]);
  });

  it('returns a blocking info alert while a withdrawal provider switch is pending', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'tx-1',
      txParams: { from: ADDRESS_MOCK },
      type: TransactionType.perpsWithdraw,
    } as never);
    mockContext({
      lighterProviderSync: {
        isSwitchingToLighter: true,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook({
      initializationState: InitializationState.Initializing,
    });

    expect(result.current).toStrictEqual([
      {
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        message: strings('alert_system.lighter_account_lookup_pending.message'),
        severity: Severity.Info,
      },
    ]);
  });

  it('returns a blocking danger alert when a withdrawal provider switch fails initialization', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'tx-1',
      txParams: { from: ADDRESS_MOCK },
      type: TransactionType.perpsWithdraw,
    } as never);
    mockContext({
      lighterProviderSync: {
        error: new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
        isSwitchingToLighter: true,
        transactionId: 'tx-1',
      },
    });

    const { result } = runHook({
      initializationState: InitializationState.Failed,
    });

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
