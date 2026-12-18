import { addBreadcrumb } from '@sentry/react-native';
import Logger from '#app/util/Logger';
import { formatSocialQueryErrorMessage } from './formatSocialQueryErrorMessage';

jest.mock('@sentry/react-native', () => ({
  addBreadcrumb: jest.fn(),
}));

jest.mock('#app/util/Logger', () => ({
  error: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('non-logging formatting', () => {
  it.each([
    [undefined, null],
    [null, null],
    [new Error('offline'), 'offline'],
    ['unavailable', 'unavailable'],
  ] as const)('formats %p for the UI', (error, expected) => {
    const message = formatSocialQueryErrorMessage(error);

    expect(message).toBe(expected);
    expect(Logger.error).not.toHaveBeenCalled();
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });
});
