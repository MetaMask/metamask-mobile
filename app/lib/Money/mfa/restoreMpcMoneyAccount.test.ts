import Engine from '../../../core/Engine';
import { hasActiveMpcKey } from '../../../core/MpcMoneyKeyring/mpc-active-key';
import Logger from '../../../util/Logger';
import {
  MpcMoneyAccountMismatchError,
  MpcMoneyAccountNoActiveKeyError,
  restoreMpcMoneyAccount,
} from './restoreMpcMoneyAccount';

jest.mock('../../../core/MpcMoneyKeyring/mpc-active-key', () => ({
  hasActiveMpcKey: jest.fn(),
}));

jest.mock('../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AuthenticationController: {
        getBearerToken: jest.fn().mockResolvedValue('bearer-token'),
      },
      MoneyAccountController: {
        createMoneyAccount: jest.fn(),
        getMoneyAccount: jest.fn(),
        setDefaultMoneyAccount: jest.fn(),
      },
      MoneyAccountLifecycleController: {
        refresh: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const mockCreateMoneyAccount = jest.mocked(
  Engine.context.MoneyAccountController.createMoneyAccount,
);
const mockGetMoneyAccount = jest.mocked(
  Engine.context.MoneyAccountController.getMoneyAccount,
);
const mockSetDefault = jest.mocked(
  Engine.context.MoneyAccountController.setDefaultMoneyAccount,
);
const mockRefresh = jest.mocked(
  Engine.context.MoneyAccountLifecycleController.refresh,
);

const mockHasActiveMpcKey = jest.mocked(hasActiveMpcKey);

const MPC_ADDRESS = '0xAbC0000000000000000000000000000000000001';
const MPC_ID = 'mpc-account-id';

const restoredAccount = (address: string) =>
  ({ id: MPC_ID, address }) as Awaited<
    ReturnType<typeof mockCreateMoneyAccount>
  >;

describe('restoreMpcMoneyAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRefresh.mockResolvedValue(undefined);
    mockGetMoneyAccount.mockReturnValue(undefined);
    mockHasActiveMpcKey.mockResolvedValue(true);
  });

  it('creates the MPC Money account, makes it the default and refreshes the lifecycle when the address matches', async () => {
    mockCreateMoneyAccount.mockResolvedValue(restoredAccount(MPC_ADDRESS));

    await restoreMpcMoneyAccount(MPC_ADDRESS.toLowerCase());

    expect(mockCreateMoneyAccount).toHaveBeenCalledWith({ type: 'mpc' });
    expect(mockSetDefault).toHaveBeenCalledWith(MPC_ID);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('resolves without waiting for the lifecycle refresh', async () => {
    mockCreateMoneyAccount.mockResolvedValue(restoredAccount(MPC_ADDRESS));
    mockRefresh.mockReturnValue(new Promise<void>(() => undefined));

    await expect(restoreMpcMoneyAccount(MPC_ADDRESS)).resolves.toBeUndefined();

    expect(mockSetDefault).toHaveBeenCalledWith(MPC_ID);
  });

  it('logs a failed lifecycle refresh without rejecting', async () => {
    const error = new Error('refresh failed');
    mockCreateMoneyAccount.mockResolvedValue(restoredAccount(MPC_ADDRESS));
    mockRefresh.mockRejectedValue(error);

    await restoreMpcMoneyAccount(MPC_ADDRESS);
    await Promise.resolve();

    expect(Logger.error).toHaveBeenCalledWith(
      error,
      'Money account lifecycle refresh failed after restore',
    );
  });

  it('throws without defaulting or refreshing when the restored address does not match', async () => {
    mockCreateMoneyAccount.mockResolvedValue(
      restoredAccount('0x0000000000000000000000000000000000000002'),
    );

    await expect(restoreMpcMoneyAccount(MPC_ADDRESS)).rejects.toThrow(
      `does not match ${MPC_ADDRESS}`,
    );

    expect(mockSetDefault).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('uses an existing MPC Money account without creating one when the address matches', async () => {
    mockGetMoneyAccount.mockReturnValue(restoredAccount(MPC_ADDRESS));

    await restoreMpcMoneyAccount(MPC_ADDRESS);

    expect(mockGetMoneyAccount).toHaveBeenCalledWith({ type: 'mpc' });
    expect(mockCreateMoneyAccount).not.toHaveBeenCalled();
    expect(mockSetDefault).toHaveBeenCalledWith(MPC_ID);
  });

  it('throws MpcMoneyAccountMismatchError without creating an account when the existing MPC account has a different address', async () => {
    mockGetMoneyAccount.mockReturnValue(
      restoredAccount('0x0000000000000000000000000000000000000002'),
    );

    await expect(restoreMpcMoneyAccount(MPC_ADDRESS)).rejects.toBeInstanceOf(
      MpcMoneyAccountMismatchError,
    );

    expect(mockCreateMoneyAccount).not.toHaveBeenCalled();
    expect(mockSetDefault).not.toHaveBeenCalled();
  });

  it('checks the MPC service for an active key with the bearer token before creating the account', async () => {
    mockCreateMoneyAccount.mockResolvedValue(restoredAccount(MPC_ADDRESS));

    await restoreMpcMoneyAccount(MPC_ADDRESS);

    expect(mockHasActiveMpcKey).toHaveBeenCalledWith('bearer-token');
  });

  it('throws MpcMoneyAccountNoActiveKeyError without creating an account when the MPC service has no active key', async () => {
    mockHasActiveMpcKey.mockResolvedValue(false);

    await expect(restoreMpcMoneyAccount(MPC_ADDRESS)).rejects.toBeInstanceOf(
      MpcMoneyAccountNoActiveKeyError,
    );

    expect(mockCreateMoneyAccount).not.toHaveBeenCalled();
    expect(mockSetDefault).not.toHaveBeenCalled();
  });

  it('does not check the MPC service when the MPC Money account already exists', async () => {
    mockGetMoneyAccount.mockReturnValue(restoredAccount(MPC_ADDRESS));

    await restoreMpcMoneyAccount(MPC_ADDRESS);

    expect(mockHasActiveMpcKey).not.toHaveBeenCalled();
  });
});
