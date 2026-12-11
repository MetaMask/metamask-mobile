import { requestPushPermissionWithAnalytics } from './request-push-permission-with-analytics';

describe('requestPushPermissionWithAnalytics', () => {
  const setup = (requestResult: boolean | Error) => {
    const calls: string[] = [];
    const trackOsPromptShown = jest.fn(() => {
      calls.push('shown');
    });
    const trackOsPromptResponse = jest.fn(() => {
      calls.push('response');
    });
    const requestPushPermission = jest.fn(async () => {
      calls.push('request');
      if (requestResult instanceof Error) {
        throw requestResult;
      }
      return requestResult;
    });
    return {
      calls,
      trackOsPromptShown,
      trackOsPromptResponse,
      requestPushPermission,
    };
  };

  it.each([
    { granted: true, response: 'allowed' },
    { granted: false, response: 'denied' },
  ])(
    'tracks the prompt around the request and returns $granted',
    async ({ granted, response }) => {
      const deps = setup(granted);

      const result = await requestPushPermissionWithAnalytics(deps);

      expect(result).toBe(granted);
      expect(deps.calls).toEqual(['shown', 'request', 'response']);
      expect(deps.trackOsPromptShown).toHaveBeenCalledWith('push_permission');
      expect(deps.trackOsPromptResponse).toHaveBeenCalledWith(
        'push_permission',
        response,
      );
    },
  );

  it('does not track a response when the request throws', async () => {
    const deps = setup(new Error('boom'));

    await expect(requestPushPermissionWithAnalytics(deps)).rejects.toThrow(
      'boom',
    );

    expect(deps.trackOsPromptShown).toHaveBeenCalledTimes(1);
    expect(deps.trackOsPromptResponse).not.toHaveBeenCalled();
  });
});
