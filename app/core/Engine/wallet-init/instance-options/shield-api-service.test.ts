import { captureException } from '@sentry/react-native';
import { getShieldApiServiceInstanceOptions } from './shield-api-service';

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

describe('getShieldApiServiceInstanceOptions', () => {
  const originalEnv = process.env.MM_API_ENV;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.MM_API_ENV;
    } else {
      process.env.MM_API_ENV = originalEnv;
    }
  });

  it('builds options with fetch, the production URL, and Sentry capture by default', () => {
    delete process.env.MM_API_ENV;

    const options = getShieldApiServiceInstanceOptions();

    expect(options).toEqual({
      fetchFunction: fetch,
      baseUrl: 'https://ruleset-engine.api.cx.metamask.io',
      captureException,
    });
  });

  it('maps MM_API_ENV=dev to the development URL', () => {
    process.env.MM_API_ENV = 'dev';

    const options = getShieldApiServiceInstanceOptions();

    expect(options.baseUrl).toBe(
      'https://ruleset-engine.dev-api.cx.metamask.io',
    );
  });

  it('maps MM_API_ENV=uat to the UAT URL', () => {
    process.env.MM_API_ENV = 'uat';

    const options = getShieldApiServiceInstanceOptions();

    expect(options.baseUrl).toBe(
      'https://ruleset-engine.uat-api.cx.metamask.io',
    );
  });
});
