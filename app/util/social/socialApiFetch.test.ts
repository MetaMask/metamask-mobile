import AppConstants from '../../core/AppConstants';
import Engine from '../../core/Engine';
import { getSocialApiUrl, socialApiFetch } from './socialApiFetch';

jest.mock('../../core/Engine', () => ({
  controllerMessenger: { call: jest.fn() },
}));

const mockCall = Engine.controllerMessenger.call as jest.Mock;
const mockFetch = jest.fn();
const HOST = AppConstants.SOCIAL_API_URL.replace(/\/$/, '');

describe('getSocialApiUrl', () => {
  it('joins the path to the host without a doubled slash', () => {
    expect(getSocialApiUrl('/api/v1/appeal')).toBe(`${HOST}/api/v1/appeal`);
  });
});

describe('socialApiFetch', () => {
  beforeEach(() => {
    mockCall.mockReset();
    mockCall.mockResolvedValue('test-token');
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: true });
    global.fetch = mockFetch;
  });

  it('sends the request to the social API with the bearer token', async () => {
    const controller = new AbortController();

    await socialApiFetch('/api/v1/appeal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: controller.signal,
    });

    expect(mockCall).toHaveBeenCalledWith(
      'AuthenticationController:getBearerToken',
    );
    expect(mockFetch).toHaveBeenCalledWith(`${HOST}/api/v1/appeal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
      },
      body: '{}',
      signal: controller.signal,
    });
  });

  it('adds the bearer token when the caller sets no headers', async () => {
    await socialApiFetch('/api/v1/positions/abc');

    expect(mockFetch).toHaveBeenCalledWith(`${HOST}/api/v1/positions/abc`, {
      headers: { Authorization: 'Bearer test-token' },
    });
  });

  it('does not call the API when there is no session', async () => {
    mockCall.mockRejectedValue(new Error('auth token expired'));

    await expect(socialApiFetch('/api/v1/appeal')).rejects.toThrow('auth');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
