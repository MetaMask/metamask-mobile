import { hasActiveMpcKey } from './mpc-active-key';
import { MPC_CLOUD_URL } from './mpc-money-keyring-builder';

jest.mock('./mpc-money-keyring-builder', () => ({
  MPC_CLOUD_URL: 'https://mpc.test/v1',
}));

const mockFetch = jest.fn();

const respond = (ok: boolean, body: unknown, status = 200) =>
  mockFetch.mockResolvedValue({
    ok,
    status,
    json: async () => body,
  });

describe('hasActiveMpcKey', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  it('posts to check-key-share with the bearer token', async () => {
    respond(true, { activeEpoch: 1 });

    await hasActiveMpcKey('token-1');

    expect(mockFetch).toHaveBeenCalledWith(`${MPC_CLOUD_URL}/check-key-share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-1',
      },
      body: '{}',
    });
  });

  it('returns true when the profile has an active epoch', async () => {
    respond(true, { activeEpoch: 2, latestShareEpoch: 2 });

    const result = await hasActiveMpcKey('token-1');

    expect(result).toBe(true);
  });

  it('returns false when the profile has only a pending share', async () => {
    respond(true, { latestShareEpoch: 1, latestBackupEpoch: 1 });

    const result = await hasActiveMpcKey('token-1');

    expect(result).toBe(false);
  });

  it('throws when the MPC service rejects the request', async () => {
    respond(false, {}, 401);

    await expect(hasActiveMpcKey('token-1')).rejects.toThrow(
      'Failed to check key share: 401',
    );
  });
});
