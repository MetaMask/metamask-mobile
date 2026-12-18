import { PROTOCOLS } from '../../../constants/deeplinks';
import SDKConnect from '../../SDKConnect/SDKConnect';
import Logger from '../../../util/Logger';
import DevLogger from '../../SDKConnect/utils/DevLogger';
import { DeeplinkManager } from '../DeeplinkManager';
import extractURLParams from './extractURLParams';
import {
  handleDappUrl,
  createDappDeeplinkIntent,
  getDappUrl,
} from '../handlers/intent/handleDappUrl';
import handleUniversalLink from '../handlers/handleUniversalLink';
import connectWithWC from '../handlers/connectWithWC';
import { Alert } from 'react-native';
import { strings } from '../../../../locales/i18n';
import AppConstants from '../../AppConstants';
import handleEthereumUrl from '../handlers/handleEthereumUrl';
import handleSolanaUrl from '../handlers/handleSolanaUrl';
import { handleWalletActivityPush } from '../handlers/intent/handleActivityDetailsUrl';
import { WALLET_ACTIVITY_DETAILS_HOST } from '../../../util/notifications/pushNotificationDeeplink';
import type { DeeplinkIntent } from '../types/DeeplinkIntent';
import {
  cancelDeeplinkProcessedTrace,
  endDeeplinkProcessedTrace,
  type DeeplinkTraceToken,
} from '../../Performance/DeeplinkPerformance';

export type DeeplinkParseMode = 'execute' | 'resolve';

async function parseDeeplink({
  deeplinkManager: instance,
  url,
  origin,
  browserCallBack,
  onHandled,
  isColdStart,
  mode = 'execute',
  processedTraceToken = null,
}: {
  deeplinkManager: DeeplinkManager;
  url: string;
  origin: string;
  browserCallBack?: (url: string) => void;
  onHandled?: () => void;
  isColdStart?: boolean;
  mode?: DeeplinkParseMode;
  processedTraceToken?: DeeplinkTraceToken | null;
}): Promise<boolean | DeeplinkIntent | null> {
  try {
    const validatedUrl = new URL(url);
    DevLogger.log('DeepLinkManager:parse validatedUrl', validatedUrl);

    const { urlObj, params } = extractURLParams(url);

    const sdkConnect = SDKConnect.getInstance();

    const protocol = urlObj.protocol.replace(':', '');
    DevLogger.log(
      `DeepLinkManager:parse sdkInit=${sdkConnect.hasInitialized()} origin=${origin} protocol=${protocol}`,
      url,
    );

    const handled = () => (onHandled ? onHandled() : false);

    const wcURL = params?.uri || urlObj.href;

    switch (protocol) {
      /* eslint-disable no-fallthrough */
      case PROTOCOLS.METAMASK:
        if (
          origin === AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION &&
          urlObj.hostname === WALLET_ACTIVITY_DETAILS_HOST
        ) {
          return handleWalletActivityPush({
            activityDetailsPath: urlObj.query,
            mode,
            handled,
            processedTraceToken,
          });
        }
      // Intentional fallthrough: other metamask:// links rewrite to https:// and route via handleUniversalLink.
      case PROTOCOLS.HTTP:
      case PROTOCOLS.HTTPS: {
        // Attempts to replace the metamask protocol with the https protocol so that it is compatible with handleUniversalLink
        const mappedUrl = url.replace(
          `${PROTOCOLS.METAMASK}://`,
          `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/`,
        );
        const { urlObj: mappedUrlObj } = extractURLParams(mappedUrl);
        const result = handleUniversalLink({
          instance,
          handled,
          urlObj: mappedUrlObj,
          browserCallBack,
          url: mappedUrl,
          source: origin,
          isColdStart,
          mode,
        });

        if (mode === 'resolve') {
          return (await result) ?? null;
        }

        Promise.resolve(result)
          .then((flowResult) => {
            if (flowResult === false) {
              cancelDeeplinkProcessedTrace({
                reason: 'rejected',
                traceToken: processedTraceToken,
              });
            } else {
              endDeeplinkProcessedTrace({
                seam: 'handler_finished',
                traceToken: processedTraceToken,
              });
            }
          })
          .catch((error) => {
            Logger.error(
              error as Error,
              'DeepLinkManager: error in detached universal link flow',
            );
            cancelDeeplinkProcessedTrace({
              reason: 'error',
              traceToken: processedTraceToken,
            });
          });
        break;
      }
      case PROTOCOLS.WC:
        if (mode === 'resolve') {
          return null;
        }
        connectWithWC({ handled, wcURL, origin, params });
        endDeeplinkProcessedTrace({
          seam: 'handler_finished',
          traceToken: processedTraceToken,
        });
        break;
      case PROTOCOLS.ETHEREUM:
        if (mode === 'resolve') {
          return null;
        }
        handled();
        handleEthereumUrl({
          url,
          origin,
        }).catch((err) => {
          Logger.error(err, 'Error handling ethereum url');
        });
        endDeeplinkProcessedTrace({
          seam: 'handler_finished',
          traceToken: processedTraceToken,
        });
        break;
      case PROTOCOLS.SOLANA:
        if (mode === 'resolve') {
          return null;
        }
        handled();
        handleSolanaUrl({ url, origin }).catch((err) => {
          Logger.error(err, 'Error handling solana url');
        });
        endDeeplinkProcessedTrace({
          seam: 'handler_finished',
          traceToken: processedTraceToken,
        });
        break;
      // Specific to the browser screen
      // For ex. navigate to a specific dapp
      case PROTOCOLS.DAPP:
        if (mode === 'resolve') {
          handled();
          return createDappDeeplinkIntent({ url: getDappUrl(urlObj) });
        }
        handleDappUrl({ handled, urlObj, browserCallBack });
        endDeeplinkProcessedTrace({
          seam: 'handler_finished',
          traceToken: processedTraceToken,
        });
        break;
      default:
        cancelDeeplinkProcessedTrace({
          reason: 'rejected',
          traceToken: processedTraceToken,
        });
        return false;
    }

    return true;
  } catch (error) {
    const isPrivateKey = url.length === 64;
    if (error && !isPrivateKey) {
      Logger.log('DeepLinkManager:parse error parsing deeplink');
      if (origin === AppConstants.DEEPLINKS.ORIGIN_QR_CODE) {
        // Navigate back first, then show alert
        onHandled?.();
        Alert.alert(
          strings('qr_scanner.unrecognized_address_qr_code_title'),
          strings('qr_scanner.unrecognized_address_qr_code_desc'),
        );
        endDeeplinkProcessedTrace({
          seam: 'handler_finished',
          traceToken: processedTraceToken,
        });
        return true;
      }
      Alert.alert(strings('deeplink.invalid'), `Invalid URL: ${url}`);
    }
    cancelDeeplinkProcessedTrace({
      reason: 'error',
      traceToken: processedTraceToken,
    });
    return false;
  }
}

export default parseDeeplink;
