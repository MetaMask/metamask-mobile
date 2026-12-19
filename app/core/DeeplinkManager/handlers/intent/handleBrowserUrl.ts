import Routes from '../../../../constants/navigation/Routes';
import { rethrowDeferredError } from '../../../../util/rethrowDeferredError';
import { EXTERNAL_LINK_TYPE } from '../../../../constants/browser';
import Logger from '../../../../util/Logger';
import type { DeeplinkIntent } from '../../types/DeeplinkIntent';
import { executeDeeplinkIntent } from '../../utils/executeDeeplinkIntent';

export const createBrowserDeeplinkIntent = ({
  url,
}: {
  url: string;
}): DeeplinkIntent => ({
  target: {
    type: 'main-stack',
    routeName: Routes.BROWSER.HOME,
    params: {
      newTabUrl: url,
      linkType: EXTERNAL_LINK_TYPE,
      timestamp: Date.now(),
    },
  },
});

function handleBrowserUrl({
  url,
  callback,
}: {
  url: string;
  callback?: (url: string) => void;
}) {
  setImmediate(() => {
    try {
      if (callback) {
        callback(url);
      } else {
        executeDeeplinkIntent(createBrowserDeeplinkIntent({ url })).catch(
          (error) => {
            Logger.error(
              error as Error,
              'DeepLinkManager: handleBrowserUrl failed',
            );
          },
        );
      }
    } catch (error) {
      rethrowDeferredError(error);
    }
  });
}

export default handleBrowserUrl;
