import { buildAutorampRequest } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import { flushPromises } from '../../../../../util/test/utils';
import { trackVbaEvent } from './vbaAnalytics';
import {
  ensureAutoramp,
  findUsableAutoramp,
  isSetupUnavailable,
  resetAutorampSetupGuard,
} from './ensureAutoramp';
import Logger from '../../../../../util/Logger';
import { TraceName } from '../../../../../util/trace';
import { endVbaCufChildTrace, startVbaCufChildTrace } from './vbaCufTrace';
import { hasDestinationDelegation } from './autorampDelegation';

const mockHydrate = jest.fn();
const mockRegister = jest.fn();
const mockCreate = jest.fn();
const mockRefreshCustomerAbilities = jest.fn();
const mockRailReadiness = jest.fn();

jest.mock('../../../../../core/Engine', () => ({
  context: {
    RampsController: {
      state: { autoramps: [] as { walletAddress: string; status: string }[] },
      hydrateVbaOnboarding: (...args: unknown[]) => mockHydrate(...args),
      registerMoneyAccountWallet: (...args: unknown[]) => mockRegister(...args),
      createAutoramp: (...args: unknown[]) => mockCreate(...args),
      refreshCustomerAbilities: (...args: unknown[]) =>
        mockRefreshCustomerAbilities(...args),
    },
  },
}));

jest.mock('@metamask/ramps-controller', () => ({
  ...jest.requireActual('@metamask/ramps-controller'),
  getAutorampDepositRailReadiness: (...args: unknown[]) =>
    mockRailReadiness(...args),
}));

const ABILITIES = {
  fiat_deposit: {},
  fiat_payout: {},
  currencies: [],
  blocking_abilities: {},
};

const MUSD_ON_MONAD = { token: 'mUSD', blockchain: 'Monad' } as const;
const USDC_ON_MONAD = { token: 'USDC', blockchain: 'Monad' } as const;

jest.mock('./vbaAnalytics', () => ({
  ...jest.requireActual('./vbaAnalytics'),
  trackVbaEvent: jest.fn(),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));
jest.mock('./vbaCufTrace', () => ({
  startVbaCufChildTrace: jest.fn(() => 'autoramp-setup-id'),
  endVbaCufChildTrace: jest.fn(),
}));
jest.mock('./autorampDelegation', () => ({
  hasDestinationDelegation: jest.fn(),
}));

const mockStartVbaCufChildTrace = jest.mocked(startVbaCufChildTrace);
const mockEndVbaCufChildTrace = jest.mocked(endVbaCufChildTrace);
const mockHasDestinationDelegation = jest.mocked(hasDestinationDelegation);

const setAutoramps = (
  autoramps: {
    id?: string;
    walletAddress: string;
    status: string;
    depositRailsSummary?: { currency?: string };
    sourceCurrency?: string;
    destination?: { token: string; blockchain: string };
  }[],
) => {
  (
    Engine.context.RampsController.state as {
      autoramps: typeof autoramps;
    }
  ).autoramps = autoramps;
};

describe('ensureAutoramp', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetAutorampSetupGuard();
    setAutoramps([]);
    mockHydrate.mockResolvedValue({ autorampStatus: 'needs_source_currency' });
    mockRegister.mockResolvedValue({ type: 'alreadyRegistered' });
    mockCreate.mockResolvedValue({ id: 'ar-new', status: 'Created' });
    mockRefreshCustomerAbilities.mockResolvedValue(ABILITIES);
    mockRailReadiness.mockReturnValue('active');
    mockHasDestinationDelegation.mockReturnValue(true);
  });

  it('waits for MoonPay after KYC, then registers and creates once', async () => {
    mockHydrate
      .mockResolvedValueOnce({
        autorampStatus: 'not_ready',
        kycStatus: 'approved',
      })
      .mockResolvedValueOnce({
        autorampStatus: 'needs_wallet_registration',
        kycStatus: 'approved',
      });

    await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe(
      'awaiting_provider',
    );
    expect(mockStartVbaCufChildTrace).toHaveBeenCalledWith(
      TraceName.VbaAutorampSetup,
    );
    expect(mockEndVbaCufChildTrace).toHaveBeenCalledWith(
      'autoramp-setup-id',
      false,
      'kyc_pending',
    );
    expect(mockCreate).not.toHaveBeenCalled();

    await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('ready');
    expect(mockRegister).toHaveBeenCalledWith({ address: '0xabc' });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(
      buildAutorampRequest('0xabc', 'BRL', MUSD_ON_MONAD),
    );
  });

  it.each([
    ['USD', 'mUSD on Monad', MUSD_ON_MONAD],
    ['BRL', 'mUSD on Monad', MUSD_ON_MONAD],
    ['EUR', 'USDC on Monad', USDC_ON_MONAD],
  ] as const)(
    'creates the autoramp in %s to %s',
    async (currency, _destinationLabel, destination) => {
      await expect(ensureAutoramp('0xabc', currency)).resolves.toBe('ready');

      expect(mockRailReadiness).toHaveBeenCalledWith(
        ABILITIES,
        currency,
        destination,
      );
      expect(mockHydrate).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceCurrency: currency,
          destination,
        }),
      );
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          source_currencies: [{ type: 'Fiat', code: currency }],
          destination_currency: { type: 'Crypto', ...destination },
        }),
      );
    },
  );

  it('does not share one run between two destinations for one fiat', async () => {
    const releases: ((value: unknown) => void)[] = [];
    mockCreate.mockImplementation(
      async () =>
        new Promise((resolve) => {
          releases.push(resolve);
        }),
    );

    const usdc = ensureAutoramp('0xabc', 'EUR', {
      destination: USDC_ON_MONAD,
    });
    const musd = ensureAutoramp('0xabc', 'EUR', {
      destination: MUSD_ON_MONAD,
    });
    await flushPromises();

    expect(mockHydrate).toHaveBeenCalledTimes(2);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    releases.forEach((release) => release({ id: 'ar-new', status: 'Created' }));
    await expect(Promise.all([usdc, musd])).resolves.toEqual([
      'ready',
      'ready',
    ]);
  });

  it('shares one create across overlapping calls', async () => {
    let releaseCreate: (value: unknown) => void = () => undefined;
    mockCreate.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseCreate = resolve;
        }),
    );

    const first = ensureAutoramp('0xabc', 'BRL');
    const second = ensureAutoramp('0xABC', 'BRL');
    await flushPromises();

    expect(mockHydrate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    releaseCreate({ id: 'ar-new', status: 'Created' });
    await expect(Promise.all([first, second])).resolves.toEqual([
      'ready',
      'ready',
    ]);
  });

  it('skips create when a usable autoramp exists', async () => {
    setAutoramps([{ walletAddress: '0xabc', status: 'Authorized' }]);

    await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('ready');
    expect(mockHydrate).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates the requested fiat when the usable autoramp is a different currency', async () => {
    setAutoramps([
      {
        walletAddress: '0xabc',
        status: 'Approved',
        depositRailsSummary: { currency: 'BRL' },
      },
    ]);
    mockHydrate.mockResolvedValue({ autorampStatus: 'ready' });

    await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        source_currencies: [{ type: 'Fiat', code: 'USD' }],
        destination_currency: { type: 'Crypto', ...MUSD_ON_MONAD },
      }),
    );
  });

  it('creates a EUR route when the stored EUR route funds another token', async () => {
    setAutoramps([
      {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'EUR',
        destination: MUSD_ON_MONAD,
      },
    ]);
    mockHydrate.mockResolvedValue({ autorampStatus: 'ready' });

    await expect(ensureAutoramp('0xabc', 'EUR')).resolves.toBe('ready');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        source_currencies: [{ type: 'Fiat', code: 'EUR' }],
        destination_currency: { type: 'Crypto', ...USDC_ON_MONAD },
      }),
    );
  });

  it('does not create again when the usable autoramp has no currency yet', async () => {
    setAutoramps([{ walletAddress: '0xabc', status: 'Created' }]);

    await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

    expect(mockHydrate).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('uses an exact currency match ahead of an earlier unlabeled autoramp', async () => {
    const autoramps = [
      { walletAddress: '0xabc', status: 'Approved' },
      {
        walletAddress: '0xabc',
        status: 'Approved',
        depositRailsSummary: { currency: 'USD' },
      },
    ];

    expect(
      findUsableAutoramp(autoramps, '0xabc', { sourceCurrency: 'USD' }),
    ).toBe(autoramps[1]);
  });

  describe('route matching', () => {
    it('matches a stored route equal to the requested one', () => {
      const stored = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'EUR',
        destination: USDC_ON_MONAD,
      };

      expect(
        findUsableAutoramp([stored], '0xabc', {
          sourceCurrency: 'EUR',
          destination: USDC_ON_MONAD,
        }),
      ).toBe(stored);
    });

    it('rejects a stored route on another fiat', () => {
      const stored = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'BRL',
        destination: MUSD_ON_MONAD,
      };

      expect(
        findUsableAutoramp([stored], '0xabc', {
          sourceCurrency: 'EUR',
          destination: USDC_ON_MONAD,
        }),
      ).toBeUndefined();
    });

    it('rejects a stored route on another destination for the same fiat', () => {
      const stored = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'EUR',
        destination: MUSD_ON_MONAD,
      };

      expect(
        findUsableAutoramp([stored], '0xabc', {
          sourceCurrency: 'EUR',
          destination: USDC_ON_MONAD,
        }),
      ).toBeUndefined();
    });

    it('matches a stored row whose route is unknown', () => {
      const stored = { walletAddress: '0xabc', status: 'Created' };

      expect(
        findUsableAutoramp([stored], '0xabc', {
          sourceCurrency: 'EUR',
          destination: USDC_ON_MONAD,
        }),
      ).toBe(stored);
    });

    it('prefers an exact route over an earlier row with an unknown route', () => {
      const unknown = { walletAddress: '0xabc', status: 'Approved' };
      const exact = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'EUR',
        destination: USDC_ON_MONAD,
      };

      expect(
        findUsableAutoramp([unknown, exact], '0xabc', {
          sourceCurrency: 'EUR',
          destination: USDC_ON_MONAD,
        }),
      ).toBe(exact);
    });

    it('returns the first usable row when no route is requested', () => {
      const first = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'BRL',
        destination: MUSD_ON_MONAD,
      };
      const second = {
        walletAddress: '0xabc',
        status: 'Approved',
        sourceCurrency: 'EUR',
        destination: USDC_ON_MONAD,
      };

      expect(findUsableAutoramp([first, second], '0xabc')).toBe(first);
    });
  });

  it.each(['RegistrationFailed', 'AuthorizationFailed'] as const)(
    'does not treat an existing %s autoramp as usable',
    async (status) => {
      setAutoramps([
        {
          walletAddress: '0xabc',
          status,
          depositRailsSummary: { currency: 'BRL' },
        },
      ]);

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
        expect.objectContaining({
          result: { kind: 'fiat', status },
        }),
      );
      expect(mockHydrate).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    },
  );

  it('does not let a failed autoramp with no currency block another fiat', async () => {
    setAutoramps([{ walletAddress: '0xabc', status: 'RegistrationFailed' }]);

    await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        source_currencies: [{ type: 'Fiat', code: 'USD' }],
      }),
    );
  });

  it.each(['RegistrationFailed', 'AuthorizationFailed'] as const)(
    'surfaces an existing %s autoramp that names only its sourceCurrency',
    async (status) => {
      setAutoramps([{ walletAddress: '0xabc', status, sourceCurrency: 'BRL' }]);

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
        expect.objectContaining({
          result: { kind: 'fiat', status },
        }),
      );
      expect(mockHydrate).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    },
  );

  it('does not treat a rejected BRL autoramp as terminal for a USD request', async () => {
    setAutoramps([
      {
        walletAddress: '0xabc',
        status: 'Rejected',
        depositRailsSummary: { currency: 'BRL' },
      },
    ]);

    await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('does not replace rejected or cancelled routes on its own', async () => {
    setAutoramps([
      {
        walletAddress: '0xabc',
        status: 'Rejected',
        depositRailsSummary: { currency: 'BRL' },
      },
      {
        walletAddress: '0xabc',
        status: 'Cancelled',
        depositRailsSummary: { currency: 'BRL' },
      },
    ]);

    await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('terminal');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not replace a rejected route named only by sourceCurrency', async () => {
    setAutoramps([
      { walletAddress: '0xabc', status: 'Rejected', sourceCurrency: 'BRL' },
    ]);

    await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('terminal');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not let a rejected autoramp with no currency block another fiat', async () => {
    setAutoramps([{ walletAddress: '0xabc', status: 'Rejected' }]);

    await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('replaces a rejected route when asked to', async () => {
    setAutoramps([{ walletAddress: '0xabc', status: 'Rejected' }]);

    await expect(
      ensureAutoramp('0xabc', 'BRL', { replaceTerminal: true }),
    ).resolves.toBe('ready');
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('surfaces an account-creation error when wallet lookup is unavailable', async () => {
    mockHydrate.mockResolvedValue({
      autorampStatus: 'needs_wallet_registration',
    });
    mockRegister.mockResolvedValue({ type: 'lookupUnavailable' });

    await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
      expect.objectContaining({
        result: { kind: 'unknown' },
      }),
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('surfaces an account-creation error when create throws', async () => {
    mockCreate.mockRejectedValue(new Error('create failed'));

    await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
      expect.objectContaining({
        result: { kind: 'unknown' },
      }),
    );
  });

  it('preserves an HTTP 500 account-creation error', async () => {
    mockCreate.mockRejectedValue({ httpStatus: 500 });

    await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
      expect.objectContaining({
        result: { kind: 'http', status: 500 },
      }),
    );
  });

  describe('delegation gate', () => {
    it('does not send a EUR create the standing delegation does not cover', async () => {
      mockHasDestinationDelegation.mockReturnValue(false);

      await expect(ensureAutoramp('0xabc', 'EUR')).rejects.toEqual(
        expect.objectContaining({ result: { kind: 'unavailable' } }),
      );

      expect(mockHasDestinationDelegation).toHaveBeenCalledWith(USDC_ON_MONAD);
      expect(mockCreate).not.toHaveBeenCalled();
      expect(trackVbaEvent).toHaveBeenCalledTimes(1);
      const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(event).toMatchObject({
        category: 'Money VBA Autoramp Create Updated',
      });
      expect(buildProperties()).toMatchObject({
        status: 'failed',
        failure_reason: 'vba_token_unavailable',
        currency_source: 'EUR',
      });
    });

    it('creates EUR in USDC once the destination is covered', async () => {
      mockHasDestinationDelegation.mockReturnValue(true);

      await expect(ensureAutoramp('0xabc', 'EUR')).resolves.toBe('ready');

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          source_currencies: [{ type: 'Fiat', code: 'EUR' }],
          destination_currency: { type: 'Crypto', ...USDC_ON_MONAD },
        }),
      );
    });

    it('lets BRL create once its mUSD destination is covered', async () => {
      await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('ready');

      expect(mockHasDestinationDelegation).toHaveBeenCalledWith(MUSD_ON_MONAD);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe('deposit rail check', () => {
    it('reads the rail from the refreshed abilities before creating', async () => {
      await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');

      expect(mockRefreshCustomerAbilities).toHaveBeenCalledTimes(1);
      expect(mockRailReadiness).toHaveBeenCalledWith(
        ABILITIES,
        'USD',
        MUSD_ON_MONAD,
      );
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('waits instead of creating while the rail is pending', async () => {
      mockRailReadiness.mockReturnValue('pending');

      await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe(
        'awaiting_provider',
      );
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('creates once the rail turns active', async () => {
      mockRailReadiness
        .mockReturnValueOnce('pending')
        .mockReturnValueOnce('active');

      await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe(
        'awaiting_provider',
      );
      await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe('ready');
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('checks the rail before creating a second fiat', async () => {
      setAutoramps([
        {
          walletAddress: '0xabc',
          status: 'Approved',
          depositRailsSummary: { currency: 'BRL' },
        },
      ]);
      mockHydrate.mockResolvedValue({ autorampStatus: 'ready' });
      mockRailReadiness.mockReturnValue('pending');

      await expect(ensureAutoramp('0xabc', 'USD')).resolves.toBe(
        'awaiting_provider',
      );
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('surfaces a 422 account-creation error without creating when the rail is blocked', async () => {
      mockRailReadiness.mockReturnValue('blocked');

      await expect(ensureAutoramp('0xabc', 'USD')).rejects.toEqual(
        expect.objectContaining({
          result: { kind: 'http', status: 422 },
        }),
      );
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('tracks a blocked rail as a failed create', async () => {
      mockRailReadiness.mockReturnValue('blocked');

      await expect(ensureAutoramp('0xabc', 'USD')).rejects.toBeDefined();

      expect(trackVbaEvent).toHaveBeenCalledTimes(1);
      const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(event).toMatchObject({
        category: 'Money VBA Autoramp Create Updated',
      });
      expect(buildProperties()).toMatchObject({
        status: 'failed',
        failure_reason: 'vba_create_failed',
        currency_source: 'USD',
      });
    });

    it('fails as unavailable without creating when mUSD is not offered', async () => {
      mockRailReadiness.mockReturnValue('unavailable');

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
        expect.objectContaining({ result: { kind: 'unavailable' } }),
      );
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('tracks mUSD not being offered with its own failure reason', async () => {
      mockRailReadiness.mockReturnValue('unavailable');

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toBeDefined();

      expect(trackVbaEvent).toHaveBeenCalledTimes(1);
      const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(event).toMatchObject({
        category: 'Money VBA Autoramp Create Updated',
      });
      expect(buildProperties()).toMatchObject({
        status: 'failed',
        failure_reason: 'vba_token_unavailable',
        currency_source: 'BRL',
      });
    });

    it('fails as unavailable when MoonPay rejects the create for the jurisdiction', async () => {
      mockCreate.mockRejectedValue(
        Object.assign(
          new Error(
            `Fetching 'https://proxy.example/neobank/autoramps' failed with status '400' - "This token is not available in the jurisdiction"`,
          ),
          { httpStatus: 400 },
        ),
      );

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
        expect.objectContaining({ result: { kind: 'unavailable' } }),
      );
      expect(trackVbaEvent).toHaveBeenCalledTimes(1);
      const [, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(buildProperties()).toMatchObject({
        failure_reason: 'vba_token_unavailable',
      });
    });

    it('checks again on the next call after mUSD was not offered', async () => {
      mockRailReadiness
        .mockReturnValueOnce('unavailable')
        .mockReturnValueOnce('active');

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toBeDefined();
      await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('ready');

      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('does not track while the rail is pending', async () => {
      mockRailReadiness.mockReturnValue('pending');

      await ensureAutoramp('0xabc', 'USD');

      expect(trackVbaEvent).not.toHaveBeenCalled();
    });

    it('creates as before when the abilities refresh fails', async () => {
      mockRefreshCustomerAbilities.mockRejectedValue(new Error('404'));

      await expect(ensureAutoramp('0xabc', 'BRL')).resolves.toBe('ready');
      expect(mockRailReadiness).not.toHaveBeenCalled();
      expect(mockCreate).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: {
            name: 'getRailReadiness',
            data: { sourceCurrency: 'BRL' },
          },
        }),
      );
    });
  });

  it.each(['RegistrationFailed', 'AuthorizationFailed'] as const)(
    'surfaces the %s fiat status returned by account creation',
    async (status) => {
      mockCreate.mockResolvedValue({ id: 'ar-new', status });

      await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
        expect.objectContaining({
          result: { kind: 'fiat', status },
        }),
      );
      const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(event).toMatchObject({
        category: 'Money VBA Autoramp Create Updated',
      });
      expect(buildProperties()).toMatchObject({
        status: 'failed',
        failure_reason: 'vba_create_failed',
      });
    },
  );

  it('tracks a succeeded create with the autoramp id and destination', async () => {
    await ensureAutoramp('0xabc', 'BRL');

    expect(trackVbaEvent).toHaveBeenCalledTimes(1);
    const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
    expect(event).toMatchObject({
      category: 'Money VBA Autoramp Create Updated',
    });
    expect(buildProperties()).toMatchObject({
      status: 'succeeded',
      autoramp_id: 'ar-new',
      currency_destination_symbol: 'mUSD',
      token_chain_id: 'eip155:143',
      currency_source: 'BRL',
    });
  });

  it('tracks a failed create once with a failure reason', async () => {
    mockCreate.mockRejectedValue(new Error('create failed'));

    await expect(ensureAutoramp('0xabc', 'BRL')).rejects.toEqual(
      expect.objectContaining({
        result: { kind: 'unknown' },
      }),
    );

    expect(trackVbaEvent).toHaveBeenCalledTimes(1);
    const [, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
    const properties = buildProperties();
    expect(properties).toMatchObject({
      status: 'failed',
      failure_reason: 'vba_create_failed',
      currency_source: 'BRL',
    });
    expect(properties).not.toHaveProperty('autoramp_id');
  });

  it('does not track when no create call is made', async () => {
    setAutoramps([{ id: 'ar-1', walletAddress: '0xabc', status: 'Approved' }]);

    await ensureAutoramp('0xabc', 'BRL');

    expect(trackVbaEvent).not.toHaveBeenCalled();
  });
});

describe('isSetupUnavailable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setAutoramps([]);
    mockRefreshCustomerAbilities.mockResolvedValue(ABILITIES);
    mockHasDestinationDelegation.mockReturnValue(true);
  });

  it('reports setup as unavailable and tracks it once when mUSD is not offered', async () => {
    mockRailReadiness.mockReturnValue('unavailable');

    await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(true);

    expect(mockRailReadiness).toHaveBeenCalledWith(
      ABILITIES,
      'EUR',
      USDC_ON_MONAD,
    );
    expect(trackVbaEvent).toHaveBeenCalledTimes(1);
    const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
    expect(event).toMatchObject({
      category: 'Money VBA Autoramp Create Updated',
    });
    expect(buildProperties()).toMatchObject({
      status: 'failed',
      failure_reason: 'vba_token_unavailable',
      currency_source: 'EUR',
    });
  });

  it('reports setup as unavailable and tracks it once when the delegation does not cover the destination', async () => {
    mockHasDestinationDelegation.mockReturnValue(false);
    mockRailReadiness.mockReturnValue('active');

    await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(true);

    expect(mockHasDestinationDelegation).toHaveBeenCalledWith(USDC_ON_MONAD);
    expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
    expect(trackVbaEvent).toHaveBeenCalledTimes(1);
    const [, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
    expect(buildProperties()).toMatchObject({
      status: 'failed',
      failure_reason: 'vba_token_unavailable',
      currency_source: 'EUR',
    });
  });

  it.each(['active', 'pending', 'blocked'] as const)(
    'leaves a customer whose readiness is %s to account setup',
    async (readiness) => {
      mockRailReadiness.mockReturnValue(readiness);

      await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(false);

      expect(trackVbaEvent).not.toHaveBeenCalled();
    },
  );

  it('leaves the customer to account setup when abilities cannot be read', async () => {
    mockRailReadiness.mockReturnValue('unavailable');
    mockRefreshCustomerAbilities.mockRejectedValue(new Error('offline'));

    await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(false);

    expect(trackVbaEvent).not.toHaveBeenCalled();
  });

  it('skips the check for a wallet whose autoramp was rejected', async () => {
    setAutoramps([{ walletAddress: '0xABC', status: 'Rejected' }]);
    mockRailReadiness.mockReturnValue('unavailable');

    await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(false);

    expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
  });

  it('checks a wallet when only another wallet has an autoramp', async () => {
    setAutoramps([{ walletAddress: '0xdef', status: 'Approved' }]);
    mockRailReadiness.mockReturnValue('unavailable');

    await expect(isSetupUnavailable('0xabc', 'EUR')).resolves.toBe(true);
  });
});
