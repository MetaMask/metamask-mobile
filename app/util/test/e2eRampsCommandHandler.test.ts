import { dispatchRampsCommand } from './e2eRampsCommandHandler';
import { storeProviderToken } from '../../components/UI/Ramp/utils/ProviderTokenVault';
import Engine from '../../core/Engine';
import Logger from '../Logger';
import DevLogger from '../../core/SDKConnect/utils/DevLogger';

jest.mock('../../components/UI/Ramp/utils/ProviderTokenVault', () => ({
  storeProviderToken: jest.fn(),
}));

jest.mock('../../core/Engine', () => ({
  context: {
    RampsController: { transakSetAccessToken: jest.fn() },
  },
}));

jest.mock('../Logger', () => ({ error: jest.fn() }));
jest.mock('../../core/SDKConnect/utils/DevLogger', () => ({ log: jest.fn() }));

const mockStoreProviderToken = storeProviderToken as jest.MockedFunction<
  typeof storeProviderToken
>;
const mockSetAccessToken = Engine.context.RampsController
  .transakSetAccessToken as jest.Mock;

const SECRET_TOKEN = 'e2e-secret-transak-token';
const SEED_TYPE = 'seed-transak-access-token';

const loggedText = (): string =>
  [
    ...(DevLogger.log as jest.Mock).mock.calls,
    ...(Logger.error as jest.Mock).mock.calls,
  ]
    .flat()
    .map((arg) => (arg instanceof Error ? arg.message : String(arg)))
    .join('\n');

describe('dispatchRampsCommand', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStoreProviderToken.mockResolvedValue({ success: true });
  });

  it('stores the token in the vault and the ramps controller', async () => {
    await dispatchRampsCommand({
      type: SEED_TYPE,
      args: {
        accessToken: SECRET_TOKEN,
        ttl: 2592000,
        created: '2026-11-01T00:00:00.000Z',
      },
    });

    const expected = {
      accessToken: SECRET_TOKEN,
      ttl: 2592000,
      created: new Date('2026-11-01T00:00:00.000Z'),
    };
    expect(mockStoreProviderToken).toHaveBeenCalledWith(expected);
    expect(mockSetAccessToken).toHaveBeenCalledWith(expected);
    expect(loggedText()).not.toContain(SECRET_TOKEN);
  });

  it('ignores other command types', async () => {
    await dispatchRampsCommand({
      type: 'export-state',
      args: { accessToken: SECRET_TOKEN, ttl: 10 },
    });

    expect(mockStoreProviderToken).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing token', { ttl: 10 }],
    ['a non-positive ttl', { accessToken: SECRET_TOKEN, ttl: 0 }],
    [
      'an invalid created date',
      { accessToken: SECRET_TOKEN, ttl: 10, created: 'not-a-date' },
    ],
  ])('ignores %s', async (_label, args) => {
    await dispatchRampsCommand({ type: SEED_TYPE, args });

    expect(mockStoreProviderToken).not.toHaveBeenCalled();
    expect(loggedText()).not.toContain(SECRET_TOKEN);
  });

  it('does not update the controller when the vault write fails', async () => {
    mockStoreProviderToken.mockResolvedValue({
      success: false,
      error: 'Failed to store Provider token',
    });

    await dispatchRampsCommand({
      type: SEED_TYPE,
      args: { accessToken: SECRET_TOKEN, ttl: 10 },
    });

    expect(mockSetAccessToken).not.toHaveBeenCalled();
  });

  it('logs only the error name when storing throws', async () => {
    mockStoreProviderToken.mockRejectedValue(new TypeError(SECRET_TOKEN));

    await dispatchRampsCommand({
      type: SEED_TYPE,
      args: { accessToken: SECRET_TOKEN, ttl: 10 },
    });

    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(loggedText()).toContain('TypeError');
    expect(loggedText()).not.toContain(SECRET_TOKEN);
  });
});
