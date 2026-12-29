import handleBrowserUrl, {
  createBrowserDeeplinkIntent,
} from '../handleBrowserUrl';
import Logger from '../../../../../util/Logger';
import { executeDeeplinkIntent } from '../../../utils/executeDeeplinkIntent';
import Routes from '../../../../../constants/navigation/Routes';
import { EXTERNAL_LINK_TYPE } from '../../../../../constants/browser';

jest.mock('../../../../../util/Logger');
jest.mock('../../../utils/executeDeeplinkIntent');

describe('handleBrowserUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('defers the callback and skips browser navigation', () => {
    const callback = jest.fn();
    const testUrl = 'https://test.com';

    handleBrowserUrl({ url: testUrl, callback });

    expect(callback).not.toHaveBeenCalled();
    jest.runOnlyPendingTimers();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(testUrl);
    expect(executeDeeplinkIntent).not.toHaveBeenCalled();
  });

  it('surfaces a synchronous callback failure on a separate timer', () => {
    const error = new Error('callback failed');
    handleBrowserUrl({
      url: 'https://test.com',
      callback: () => {
        throw error;
      },
    });

    jest.runOnlyPendingTimers();

    expect(() => jest.runOnlyPendingTimers()).toThrow(error);
  });

  it('logs rejected navigation after deferred dispatch', async () => {
    const error = new Error('navigation failed');
    jest.mocked(executeDeeplinkIntent).mockRejectedValueOnce(error);
    const url = 'https://test.com';

    handleBrowserUrl({ url });

    expect(executeDeeplinkIntent).not.toHaveBeenCalled();
    await jest.runOnlyPendingTimersAsync();
    expect(executeDeeplinkIntent).toHaveBeenCalledWith(
      createBrowserDeeplinkIntent({ url }),
    );
    expect(Logger.error).toHaveBeenCalledWith(
      error,
      'DeepLinkManager: handleBrowserUrl failed',
    );
  });

  it('creates a browser tab startup intent', () => {
    const intent = createBrowserDeeplinkIntent({
      url: 'https://test.com',
    });

    expect(intent).toEqual({
      target: {
        type: 'main-stack',
        routeName: Routes.BROWSER.HOME,
        params: {
          newTabUrl: 'https://test.com',
          linkType: EXTERNAL_LINK_TYPE,
          timestamp: expect.any(Number),
        },
      },
    });
  });
});
