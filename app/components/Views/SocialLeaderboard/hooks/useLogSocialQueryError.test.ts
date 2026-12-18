import { HttpError } from '@metamask/controller-utils';
import { addBreadcrumb } from '@sentry/react-native';
import { renderHook } from '@testing-library/react-native';
import Logger from '#app/util/Logger';
import type { SocialFailureContext } from '#app/util/social/socialServiceTelemetry';
import { useLogSocialQueryError } from './useLogSocialQueryError';

jest.mock('@sentry/react-native', () => ({
  addBreadcrumb: jest.fn(),
}));

jest.mock('#app/util/Logger', () => ({
  error: jest.fn(),
}));

const context = {
  operation: 'fetch_profile_accounts',
  endpoint: 'profile_accounts',
} satisfies SocialFailureContext;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useLogSocialQueryError', () => {
  it('reports a shared failure once across observers and ignores recovery', () => {
    const initialProps: { failure: Error | null } = {
      failure: new Error('private failure'),
    };

    const { rerender } = renderHook(
      ({ failure }) => {
        useLogSocialQueryError(failure, context);
        useLogSocialQueryError(failure, context);
      },
      { initialProps },
    );
    rerender({ failure: null });

    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('reports HTTP failures once without exposing the error message', () => {
    const error = new HttpError(404, 'private details');

    renderHook(() => useLogSocialQueryError(error, context));

    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'social_service',
      level: 'error',
      data: {
        operation: context.operation,
        kind: 'http',
        httpStatus: 404,
      },
    });
  });
});
