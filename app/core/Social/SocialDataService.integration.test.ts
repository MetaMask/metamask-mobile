import { buildSocialIntegrationHarness } from '../../../tests/integration/harnesses/social';
import { createPosition, jsonResponse } from './testUtils';

describe('Mobile Social data service', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => harness.destroy());

  it('uses the current bearer on a new read instead of reusing an earlier result', async () => {
    const { api, auth, fetchMock } = harness;
    const position = createPosition();
    const input = { positionId: position.positionId };
    auth.getBearerToken
      .mockResolvedValueOnce('first-test-bearer')
      .mockResolvedValueOnce('second-test-bearer');
    fetchMock
      .mockResolvedValueOnce(jsonResponse(undefined, 404))
      .mockResolvedValueOnce(jsonResponse(position));

    const first = await api.fetchPositionById(input);
    const second = await api.fetchPositionById(input);

    expect(first).toBeNull();
    expect(second).toEqual(position);
    expect(fetchMock.mock.calls.map(([, init]) => init?.headers)).toEqual([
      expect.objectContaining({ Authorization: 'Bearer first-test-bearer' }),
      expect.objectContaining({ Authorization: 'Bearer second-test-bearer' }),
    ]);
  });

  it('preserves a no-content command and never replays a transient write failure', async () => {
    const { api, fetchMock } = harness;
    fetchMock
      .mockResolvedValueOnce(jsonResponse(undefined, 204))
      .mockResolvedValueOnce(jsonResponse(undefined, 503));

    const first = await api.refreshNotificationPreferencesCache();
    const second = api.refreshNotificationPreferencesCache();

    expect(first).toBeUndefined();
    await expect(second).rejects.toMatchObject({ httpStatus: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
