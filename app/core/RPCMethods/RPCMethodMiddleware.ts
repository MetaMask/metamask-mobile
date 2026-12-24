import { MutableRefObject } from 'react';
import { Alert, ImageSourcePropType } from 'react-native';
import { getVersion } from 'react-native-device-info';
import { createAsyncMiddleware } from '@metamask/json-rpc-engine';
import { providerErrors, rpcErrors } from '@metamask/rpc-errors';
import { SetFlowLoadingTextOptions } from '@metamask/approval-controller';
import { recoverPersonalSignature } from '@metamask/eth-sig-util';
import { rejectOriginPendingApprovals } from '../../util/permissions';
import { CaipChainId } from '@metamask/utils';
import { Hex, hexToBigInt } from '@metamask/byte-utils';
import { methodHandlers } from '@metamask/eip1193-permission-middleware';
import RPCMethods from './index.js';
import { toHex } from '@metamask/controller-utils';
import {
  MethodNames,
  PermissionController,
  PermissionDoesNotExistError,
  RequestedPermissions,
} from '@metamask/permission-controller';
import { blockTagParamIndex } from '../../util/networks';
import { polyfillGasPrice } from './utils';
import ImportedEngine from '../Engine';
import { resemblesAddress, safeToChecksumAddress } from '../../util/address';
import { store } from '../../store';
import { v1 as random } from 'uuid';
import { getPermittedAccounts } from '../Permissions';
import AppConstants from '../AppConstants';
import { TransportType } from '../../components/hooks/useAnalytics/useAnalytics.types';
import PPOMUtil, { type PPOMRequest } from '../../lib/ppom/ppom-util';
import { setEventStageError, setEventStage } from '../../actions/rpcEvents';
import { isWhitelistedRPC, RPCStageTypes } from '../../reducers/rpcEvents';
import { regex } from '../../../app/util/regex';
import { isSecretRecoveryPhraseOrPrivateKey } from '../../util/validators';
import { getHost } from '../../util/browser';
import type { ScanSuccess } from '../../components/Views/QRTabSwitcher';
import Logger from '../../../app/util/Logger';
import DevLogger from '../SDKConnect/utils/DevLogger';
import { addTransaction } from '../../util/transaction-controller';
import Routes from '../../constants/navigation/Routes';
import { endTrace, trace, TraceName } from '../../util/trace';
import {
  MessageParamsTyped,
  SignatureController,
} from '@metamask/signature-controller';
import type { NetworkController } from '@metamask/network-controller';
import requestEthereumAccounts from './eth-request-accounts';
import {
  getCaip25PermissionFromLegacyPermissions,
  requestPermittedChainsPermissionIncremental,
} from '@metamask/chain-agnostic-permission';
import { preprocessTypedSignRequest } from '../../components/Views/confirmations/utils/typed-sign-security';
import {
  isExternalAppOrigin,
  isExternalAppRequestSource,
} from '../../util/origin';

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Engine = ImportedEngine as any;

let appVersion = '';

const SCAN_QR_CODE_USER_CANCELLED = 'USER_CANCELLED';
export const SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE =
  'The scanned QR code contains content that cannot be shared with this site.';

export const SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES = {
  confirmAccountCreation: 'snap_manageAccounts:confirmAccountCreation',
  confirmAccountRemoval: 'snap_manageAccounts:confirmAccountRemoval',
  showSnapAccountRedirect: 'snap_manageAccounts:showSnapAccountRedirect',
  showNameSnapAccount: 'snap_manageAccounts:showNameSnapAccount',
};

export enum ApprovalTypes {
  CONNECT_ACCOUNTS = 'CONNECT_ACCOUNTS',
  SIGN_MESSAGE = 'SIGN_MESSAGE',
  ADD_ETHEREUM_CHAIN = 'ADD_ETHEREUM_CHAIN',
  SWITCH_ETHEREUM_CHAIN = 'SWITCH_ETHEREUM_CHAIN',
  REQUEST_PERMISSIONS = 'wallet_requestPermissions',
  PERSONAL_SIGN = 'personal_sign',
  ETH_SIGN_TYPED_DATA = 'eth_signTypedData',
  WATCH_ASSET = 'wallet_watchAsset',
  TRANSACTION = 'transaction',
  RESULT_ERROR = 'result_error',
  RESULT_SUCCESS = 'result_success',
  SMART_TRANSACTION_STATUS = 'smart_transaction_status',
  CONFIRM_MEMBERSHIP = 'confirm_membership',
  INSTALL_SNAP = 'wallet_installSnap',
  UPDATE_SNAP = 'wallet_updateSnap',
  SNAP_DIALOG = 'snap_dialog',
  WALLET_SCAN_QR_CODE = 'wallet_scanQRCode',
}

export interface RPCMethodsMiddleParameters {
  hostname: string;
  channelId?: string; // Used for remote connections
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getProviderState: (origin?: string, networkClientId?: string) => any;
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  navigation: any;
  url: MutableRefObject<string>;
  title: MutableRefObject<string>;
  icon: MutableRefObject<ImageSourcePropType | undefined>;
  // For the browser
  tabId: number | '' | false;
  // For WalletConnect
  isWalletConnect: boolean;
  // For MM SDK
  isMMSDK: boolean;
  analytics: { [key: string]: string | boolean };
}

/**
 * Determines the CAIP-2 scope of a request, used to narrow the permitted
 * accounts that the request's address is validated against. Uses, in order of
 * precedence: the explicit chain ID, the `scope` added to the request by the
 * multichain middleware, and the chain ID of the request's network client.
 *
 * @param networkClientId - The ID of the network client the request was made on.
 * @param chainId - An explicit chain ID (hex, decimal string or number), if the request specifies one.
 * @param requestScope - The CAIP-2 scope of the request, if it was made through the multichain API.
 * @returns The CAIP-2 scope.
 */
const getRequestScope = (
  networkClientId: string,
  chainId?: number | string,
  requestScope?: CaipChainId,
): CaipChainId | undefined => {
  if (chainId) {
    return `eip155:${BigInt(chainId).toString(10)}`;
  }

  if (requestScope) {
    return requestScope;
  }

  const { chainId: networkChainId } =
    Engine.context.NetworkController.getNetworkClientById(
      networkClientId,
    ).configuration;
  return `eip155:${hexToBigInt(networkChainId).toString(10)}`;
};

// Also used by WalletConnect.js.
export const checkActiveAccountAndChainId = async ({
  address,
  chainId,
  channelId,
  hostname,
  isWalletConnect,
  networkClientId,
  scope,
}: {
  address?: string;
  chainId?: number | string;
  channelId?: string;
  hostname: string;
  isWalletConnect: boolean;
  networkClientId: string;
  scope?: CaipChainId;
}) => {
  let isInvalidAccount = false;
  const origin = channelId ?? hostname;

  if (address) {
    const formattedAddress = safeToChecksumAddress(address);
    DevLogger.log('checkActiveAccountAndChainId', {
      address,
      chainId,
      channelId,
      hostname,
      formattedAddress,
    });

    const permissionsController = (
      Engine.context as {
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        PermissionController: PermissionController<any, any>;
      }
    ).PermissionController;
    DevLogger.log(
      `checkActiveAccountAndChainId channelId=${channelId} isWalletConnect=${isWalletConnect} hostname=${hostname}`,
      permissionsController.state,
    );

    const accounts = getPermittedAccounts(origin, {
      scope: getRequestScope(networkClientId, chainId, scope),
    });
    const normalizedAccounts = accounts.map(safeToChecksumAddress);

    if (!normalizedAccounts.includes(formattedAddress)) {
      DevLogger.log(`invalid accounts ${formattedAddress}`, normalizedAccounts);
      isInvalidAccount = true;
      if (accounts.length > 0) {
        // Permissions issue --- requesting incorrect address
        throw rpcErrors.invalidParams({
          message: `Invalid parameters: must provide a permitted Ethereum address.`,
        });
      }
    }

    if (isInvalidAccount) {
      throw rpcErrors.invalidParams({
        message: `Invalid parameters: must provide an Ethereum address.`,
      });
    }
  }

  DevLogger.log(
    `checkActiveAccountAndChainId isInvalidAccount=${isInvalidAccount}`,
  );

  if (chainId) {
    const networkController = (
      Engine.context as { NetworkController: NetworkController }
    ).NetworkController;

    const networkConfig =
      networkController.getNetworkConfigurationByNetworkClientId(
        networkClientId || '',
      );
    const activeChainId = networkConfig?.chainId;
    if (!activeChainId) {
      throw rpcErrors.internal({
        message: `Failed to get active chainId.`,
      });
    }

    const chainIdRequest = toHex(chainId);

    if (activeChainId !== chainIdRequest) {
      Alert.alert(
        `Active chainId is ${activeChainId} but received ${chainIdRequest}`,
      );
      throw rpcErrors.invalidParams({
        message: `Invalid parameters: active chainId is different than the one provided.`,
      });
    }
  }
};

/**
 * Attach `remote_session_id` only when the upstream bridge supplied one.
 * Don't inline as `analytics?.remote_session_id`: bridges emit `''` for older
 * SDKs without an anonId, and the schema requires the property be absent on
 * non-remote paths.
 */
const withRemoteSessionId = (
  analytics:
    | { remote_session_id?: string; connection_session_id?: string }
    | undefined,
): Partial<{ remote_session_id: string; connection_session_id: string }> => ({
  ...(analytics?.remote_session_id
    ? { remote_session_id: analytics.remote_session_id }
    : {}),
  ...(analytics?.connection_session_id
    ? { connection_session_id: analytics.connection_session_id }
    : {}),
});

const generateRawSignature = async ({
  version,
  req,
  hostname,
  url,
  title,
  icon,
  analytics,
  chainId,
  channelId,
  getSource,
  isWalletConnect,
  checkTabActive,
}: {
  version: string;
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  req: any;
  hostname: string;
  url: MutableRefObject<string>;
  title: MutableRefObject<string>;
  icon: MutableRefObject<ImageSourcePropType | undefined>;
  analytics: { [key: string]: string | boolean };
  chainId: number;
  isMMSDK: boolean;
  channelId?: string;
  getSource: () => string;
  isWalletConnect: boolean;
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  checkTabActive: any;
}) => {
  endTrace({ name: TraceName.Middleware, id: req.id });

  const signatureController = Engine.context
    .SignatureController as SignatureController;

  const pageMeta = {
    meta: {
      url: url.current,
      title: title.current,
      icon: icon.current,
      channelId,
      analytics: {
        request_source: getSource(),
        remote_request_platform: analytics?.platform,
        ...withRemoteSessionId(analytics),
      },
    },
  };

  checkTabActive();
  await checkActiveAccountAndChainId({
    hostname,
    channelId,
    address: req.params[0],
    chainId,
    isWalletConnect,
    networkClientId: req.networkClientId,
    scope: req.scope,
  });

  const rawSig = await signatureController.newUnsignedTypedMessage(
    {
      data: preprocessTypedSignRequest(req.params[1]),
      from: req.params[0],
      requestId: req.id,
      ...pageMeta,
      channelId,
      origin: hostname,
      securityAlertResponse: req.securityAlertResponse,
    } as MessageParamsTyped,
    req,
    version,
    {
      parseJsonData: false,
    },
    { traceContext: req.traceContext },
  );

  endTrace({ name: TraceName.Signature, id: req.id });

  return rawSig;
};

/**
 * Gets the dependency hooks used by methods from {@link getRpcMethodMiddleware}
 * @param origin - The origin of the connection.
 * @returns The hooks object.
 */
export const getRpcMethodMiddlewareHooks = ({
  origin,
  url,
  title,
  icon,
  analytics,
  channelId,
  getSource,
}: {
  origin: string;
  url: MutableRefObject<string>;
  title: MutableRefObject<string>;
  icon: MutableRefObject<ImageSourcePropType | undefined>;
  analytics: { [key: string]: string | boolean };
  channelId?: string;
  getSource: () => string;
}) => ({
  getCaveat: ({ target, caveatType }: { target: string; caveatType: string }) =>
    Engine.context.PermissionController.getCaveat(origin, target, caveatType),
  requestPermittedChainsPermissionIncrementalForOrigin: (options: {
    chainId: Hex;
    autoApprove: boolean;
  }) =>
    requestPermittedChainsPermissionIncremental({
      ...options,
      origin,
      hooks: {
        grantPermissionsIncremental:
          Engine.context.PermissionController.grantPermissionsIncremental.bind(
            Engine.context.PermissionController,
          ),
        requestPermissionsIncremental: (
          subject,
          requestedPermissions,
          incrementalOptions,
        ) =>
          Engine.context.PermissionController.requestPermissionsIncremental(
            subject,
            requestedPermissions,
            {
              ...incrementalOptions,
              metadata: {
                ...incrementalOptions?.metadata,
                pageMeta: {
                  url: url.current,
                  title: title.current,
                  icon: icon.current,
                  channelId,
                  analytics: {
                    request_source: getSource(),
                    remote_request_platform: analytics?.platform,
                    ...withRemoteSessionId(analytics),
                  },
                },
              },
            },
          ),
      },
    }),
  hasApprovalRequestsForOrigin: () =>
    Engine.context.ApprovalController.hasRequest({ origin }),
  getCurrentChainIdForDomain: (domain: string) => {
    const networkClientId =
      Engine.context.SelectedNetworkController.getNetworkClientIdForDomain(
        domain,
      );
    const { chainId } =
      Engine.context.NetworkController.getNetworkConfigurationByNetworkClientId(
        networkClientId,
      );
    return chainId;
  },
  getNetworkConfigurationByChainId:
    Engine.context.NetworkController.getNetworkConfigurationByChainId.bind(
      Engine.context.NetworkController,
    ),
  rejectApprovalRequestsForOrigin: () => rejectOriginPendingApprovals(origin),
});

/**
 * Handle RPC methods called by dapps
 */
export const getRpcMethodMiddleware = ({
  hostname,
  channelId,
  getProviderState,
  navigation,
  // Website info
  url,
  title,
  icon,
  // For the browser
  tabId,
  // For WalletConnect
  isWalletConnect,
  // For MM SDK
  isMMSDK,
  // For analytics
  analytics,
}: RPCMethodsMiddleParameters) => {
  // Make sure to always have the correct origin
  hostname = hostname
    .replace(AppConstants.MM_SDK.SDK_REMOTE_ORIGIN, '')
    .replace(AppConstants.MM_SDK.SDK_CONNECT_V2_ORIGIN, '');
  const origin = channelId ?? hostname;

  const getSource = () => {
    if (analytics?.isRemoteConn) {
      return analytics?.transport === TransportType.MWP
        ? AppConstants.REQUEST_SOURCES.MM_CONNECT
        : AppConstants.REQUEST_SOURCES.SDK_REMOTE_CONN;
    }
    if (isWalletConnect) return AppConstants.REQUEST_SOURCES.WC;
    return AppConstants.REQUEST_SOURCES.IN_APP_BROWSER;
  };

  /**
   * Drop `req.origin` when the request arrived over a remote transport
   * (WalletConnect / SDK v1 / MetaMask Connect), so it never influences the
   * PPOM security scan. On those paths the origin is self-reported by the
   * dapp and unverifiable, and Blockaid treats the URL as a core heuristic
   * that can flip a verdict between malicious and benign. In-app browser
   * requests keep their origin, which the wallet itself verified by loading
   * the page.
   */
  const sanitizeRequestForPPOM = <Request extends PPOMRequest>(
    req: Request,
  ) => {
    const isVerifiableOrigin =
      getSource() === AppConstants.REQUEST_SOURCES.IN_APP_BROWSER;
    return isVerifiableOrigin ? req : { ...req, origin: undefined };
  };

  /**
   * Validate a request with PPOM, dropping `req.origin` for remote
   * transports (see {@link sanitizeRequestForPPOM}).
   */
  const validateRequestWithPPOM = (req: PPOMRequest) =>
    PPOMUtil.validateRequest(sanitizeRequestForPPOM(req));

  const hooks = getRpcMethodMiddlewareHooks({
    origin,
    url,
    title,
    icon,
    analytics,
    channelId,
    getSource,
  });

  DevLogger.log(
    `getRpcMethodMiddleware hostname=${hostname} channelId=${channelId}`,
  );
  // all user facing RPC calls not implemented by the provider
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createAsyncMiddleware(async (req: any, res: any, next: any) => {
    // Used by eth_accounts and eth_coinbase RPCs.
    const getEthAccounts = async () => {
      const accounts = getPermittedAccounts(origin);
      res.result = accounts;
    };

    const checkTabActive = () => {
      if (!tabId) return true;
      const { browser } = store.getState();
      if (tabId !== browser.activeTab)
        throw providerErrors.userRejectedRequest();
    };

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const setApprovalFlowLoadingText = (opts: SetFlowLoadingTextOptions) => {
      Engine.context.ApprovalController.setFlowLoadingText(opts);
    };

    const requestUserApproval = async ({
      type = '',
      requestData = {},
      shouldClearPendingRequests = true,
    }) => {
      checkTabActive();
      if (shouldClearPendingRequests) {
        await Engine.context.ApprovalController.clearRequests(
          providerErrors.userRejectedRequest(),
        );
      }

      const responseData = await Engine.context.ApprovalController.add({
        origin: hostname,
        type,
        requestData: {
          ...requestData,
          pageMeta: {
            url: url.current,
            title: title.current,
            icon: icon.current,
            channelId,
            analytics: {
              request_source: getSource(),
              remote_request_platform: analytics?.platform,
              ...withRemoteSessionId(analytics),
            },
          },
        },
        id: random(),
      });
      return responseData;
    };

    const rpcMethods: Record<string, () => unknown> = {
      wallet_revokePermissions: async () =>
        await methodHandlers[MethodNames.RevokePermissions].implementation(
          req,
          res,
          next,
          (err) => {
            if (err) {
              throw err;
            }
          },
          {
            revokePermissionsForOrigin: (permissionKeys) => {
              try {
                Engine.context.PermissionController.revokePermissions({
                  [origin]: permissionKeys,
                });
              } catch (e) {
                // we dont want to handle errors here because
                // the revokePermissions api method should just
                // return `null` if the permissions were not
                // successfully revoked or if the permissions
                // for the origin do not exist
              }
            },
          },
        ),
      wallet_getPermissions: async () =>
        new Promise<void>((resolve) => {
          const handle = methodHandlers[
            MethodNames.GetPermissions
          ].implementation(
            req,
            res,
            next,
            () => {
              resolve(undefined);
            },
            {
              getAccounts: (...args) => getPermittedAccounts(origin, ...args),
              getPermissionsForOrigin:
                Engine.context.PermissionController.getPermissions.bind(
                  Engine.context.PermissionController,
                  channelId ?? hostname,
                ),
            },
          );
          handle?.catch((error) => {
            Logger.error(error as Error, 'Failed to get permissions');
          });
        }),
      wallet_requestPermissions: async () =>
        new Promise<void>((resolve, reject) => {
          methodHandlers[MethodNames.RequestPermissions]
            .implementation(
              req,
              res,
              next,
              (err) => {
                if (err) {
                  return reject(err);
                }
                resolve(undefined);
              },
              {
                getAccounts: (...args) => getPermittedAccounts(origin, ...args),
                getCaip25PermissionFromLegacyPermissionsForOrigin: (
                  requestedPermissions?: RequestedPermissions,
                ) =>
                  getCaip25PermissionFromLegacyPermissions(
                    requestedPermissions,
                  ) as unknown as RequestedPermissions,
                requestPermissionsForOrigin: (requestedPermissions) =>
                  Engine.context.PermissionController.requestPermissions(
                    { origin: channelId ?? hostname },
                    requestedPermissions,
                    {
                      metadata: {
                        isEip1193Request: true,
                      },
                    },
                  ),
              },
            )
            ?.then(resolve)
            .catch(reject);
        }),
      eth_getTransactionByHash: async () => {
        res.result = await polyfillGasPrice(
          'getTransactionByHash',
          origin,
          req.params,
        );
      },
      eth_getTransactionByBlockHashAndIndex: async () => {
        res.result = await polyfillGasPrice(
          'getTransactionByBlockHashAndIndex',
          origin,
          req.params,
        );
      },
      eth_getTransactionByBlockNumberAndIndex: async () => {
        res.result = await polyfillGasPrice(
          'getTransactionByBlockNumberAndIndex',
          origin,
          req.params,
        );
      },
      eth_chainId: () => {
        const networkConfiguration =
          Engine.context.NetworkController.getNetworkConfigurationByNetworkClientId(
            req.networkClientId,
          );
        res.result = networkConfiguration.chainId;
      },
      eth_hashrate: () => {
        res.result = '0x00';
      },
      eth_mining: () => {
        res.result = false;
      },
      net_listening: () => {
        res.result = true;
      },
      net_version: async () => {
        const networkProviderState = await getProviderState(
          origin,
          req.networkClientId,
        );
        res.result = networkProviderState.networkVersion;
      },
      eth_requestAccounts: async () =>
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        new Promise<any>((resolve, reject) => {
          requestEthereumAccounts
            .implementation(
              req,
              res,
              next,
              (err: Error) => {
                if (err) {
                  return reject(err);
                }
                resolve(undefined);
              },
              {
                getAccounts: (opts?: { ignoreLock?: boolean }) =>
                  getPermittedAccounts(origin, opts),
                getCaip25PermissionFromLegacyPermissionsForOrigin: (
                  requestedPermissions?: RequestedPermissions,
                ) =>
                  getCaip25PermissionFromLegacyPermissions(
                    requestedPermissions,
                  ),
                requestPermissionsForOrigin: (
                  requestedPermissions: RequestedPermissions,
                ) =>
                  Engine.context.PermissionController.requestPermissions(
                    { origin: channelId ?? hostname },
                    requestedPermissions,
                    {
                      metadata: {
                        isEip1193Request: true,
                      },
                    },
                  ),
                getUnlockPromise: () => {
                  if (Engine.context.KeyringController.isUnlocked()) {
                    return Promise.resolve();
                  }
                  return new Promise((resolveUnlock) => {
                    Engine.controllerMessenger.subscribeOnceIf(
                      'KeyringController:unlock',
                      resolveUnlock,
                      () => true,
                    );
                  });
                },
              },
            )
            ?.then(resolve)
            .catch(reject);
        }),
      eth_accounts: getEthAccounts,
      eth_coinbase: getEthAccounts,
      parity_defaultAccount: getEthAccounts,
      eth_sendTransaction: async () => {
        checkTabActive();
        const transactionAnalytics = {
          dapp_url: url.current,
          request_source: getSource(),
          ...withRemoteSessionId(analytics),
        };
        return RPCMethods.eth_sendTransaction({
          hostname,
          // eth_sendTransaction forwards this request to the PPOM security
          // scan. ppom-util already drops origins it can recognize as
          // unverifiable (transport prefixes, bare connection UUIDs,
          // deeplink/qr-code placeholders), but that net has a hole: SDK v1
          // channel ids arrive via deeplink params unvalidated, so a
          // malicious sender could pick a domain-looking channel id that
          // slips through and reaches Blockaid as a plausible origin. The
          // transport is known here, so drop the origin at the source for
          // anything that is not the in-app browser, mirroring the signature
          // handlers (validateRequestWithPPOM).
          req: sanitizeRequestForPPOM(req),
          res,
          sendTransaction: addTransaction,
          validateAccountAndChainId: async ({
            from,
            chainId,
          }: {
            from?: string;
            chainId?: number;
          }) => {
            await checkActiveAccountAndChainId({
              hostname,
              address: from,
              channelId,
              chainId,
              isWalletConnect,
              networkClientId: req.networkClientId,
              scope: req.scope,
            });
          },
          analytics: transactionAnalytics,
        });
      },

      personal_sign: async () => {
        const firstParam = req.params[0];
        const secondParam = req.params[1];
        const params = {
          data: firstParam,
          from: secondParam,
          requestId: req.id,
        };

        if (resemblesAddress(firstParam) && !resemblesAddress(secondParam)) {
          params.data = secondParam;
          params.from = firstParam;
        }

        const pageMeta = {
          meta: {
            url: url.current,
            channelId,
            title: title.current,
            icon: icon.current,
            analytics: {
              request_source: getSource(),
              remote_request_platform: analytics?.platform,
              ...withRemoteSessionId(analytics),
            },
          },
        };

        const signatureController = Engine.context
          .SignatureController as SignatureController;

        checkTabActive();
        await checkActiveAccountAndChainId({
          hostname,
          channelId,
          address: params.from,
          isWalletConnect,
          networkClientId: req.networkClientId,
          scope: req.scope,
        });

        DevLogger.log(`personal_sign`, params, pageMeta, hostname);

        trace(
          { name: TraceName.PPOMValidation, parentContext: req.traceContext },
          () => validateRequestWithPPOM(req),
        );

        const rawSig = await signatureController.newUnsignedPersonalMessage(
          {
            ...params,
            ...pageMeta,
            origin: hostname,
          },
          req,
          { traceContext: req.traceContext },
        );

        endTrace({ name: TraceName.Signature, id: req.id });

        res.result = rawSig;
      },

      personal_ecRecover: () => {
        const data = req.params[0];
        const signature = req.params[1];
        const address = recoverPersonalSignature({ data, signature });

        res.result = address;
      },

      parity_checkRequest: () => {
        // This method is retained for legacy reasons
        // It doesn't serve it's intended purpose anymore of checking parity requests,
        // because our API doesn't support parity requests.
        res.result = null;
      },

      eth_signTypedData: async () => {
        endTrace({ name: TraceName.Middleware, id: req.id });

        const pageMeta = {
          meta: {
            url: url.current,
            title: title.current,
            icon: icon.current,
            channelId,
            analytics: {
              request_source: getSource(),
              remote_request_platform: analytics?.platform,
              ...withRemoteSessionId(analytics),
            },
          },
        };

        const signatureController = Engine.context
          .SignatureController as SignatureController;

        checkTabActive();
        await checkActiveAccountAndChainId({
          hostname,
          channelId,
          address: req.params[1],
          isWalletConnect,
          networkClientId: req.networkClientId,
          scope: req.scope,
        });

        trace(
          { name: TraceName.PPOMValidation, parentContext: req.traceContext },
          () => validateRequestWithPPOM(req),
        );

        const rawSig = await signatureController.newUnsignedTypedMessage(
          {
            data: req.params[0],
            from: req.params[1],
            requestId: req.id,
            ...pageMeta,
            origin: hostname,
          },
          req,
          'V1',
          { parseJsonData: false },
          { traceContext: req.traceContext },
        );

        endTrace({ name: TraceName.Signature, id: req.id });

        res.result = rawSig;
      },

      eth_signTypedData_v3: async () => {
        const data =
          typeof req.params[1] === 'string'
            ? JSON.parse(req.params[1])
            : req.params[1];
        const chainId = data.domain.chainId;

        trace(
          { name: TraceName.PPOMValidation, parentContext: req.traceContext },
          () => validateRequestWithPPOM(req),
        );

        res.result = await generateRawSignature({
          version: 'V3',
          req,
          hostname,
          url,
          title,
          icon,
          analytics,
          isMMSDK,
          channelId,
          isWalletConnect,
          chainId,
          getSource,
          checkTabActive,
        });
      },

      eth_signTypedData_v4: async () => {
        const data =
          typeof req.params[1] === 'string'
            ? JSON.parse(req.params[1])
            : req.params[1];
        const chainId = data.domain.chainId;

        trace(
          { name: TraceName.PPOMValidation, parentContext: req.traceContext },
          () => validateRequestWithPPOM(req),
        );

        res.result = await generateRawSignature({
          version: 'V4',
          req,
          hostname,
          url,
          title,
          icon,
          analytics,
          isMMSDK,
          channelId,
          isWalletConnect,
          chainId,
          getSource,
          checkTabActive,
        });
      },

      web3_clientVersion: async () => {
        if (!appVersion) {
          appVersion = await getVersion();
        }
        const buildType = process.env.METAMASK_BUILD_TYPE;
        const version =
          buildType === 'main' || buildType === 'qa'
            ? appVersion
            : `${appVersion}-${buildType}`;
        res.result = `MetaMask/${version}/Mobile`;
      },

      wallet_scanQRCode: async () => {
        // Leave other pending approvals alone: a site must not be able to
        // cancel an unrelated confirmation by asking for a scan.
        await requestUserApproval({
          type: ApprovalTypes.WALLET_SCAN_QR_CODE,
          shouldClearPendingRequests: false,
        });

        return new Promise<void>((resolve, reject) => {
          checkTabActive();
          const [pattern] = Array.isArray(req.params) ? req.params : [];
          // Same policy as the confirmation "Request from" rows: remote
          // transports self-report their hostname, so it is not shown.
          const isUnverifiableRequester =
            isExternalAppOrigin(origin) ||
            isExternalAppRequestSource(getSource());
          navigation.navigate(Routes.QR_TAB_SWITCHER, {
            origin: AppConstants.QR_SCANNER.ORIGIN_DAPP_REQUEST,
            requesterName: isUnverifiableRequester
              ? undefined
              : getHost(hostname),
            onScanSuccess: (data: ScanSuccess | string, content?: string) => {
              const scannedContent =
                typeof data === 'string'
                  ? data
                  : (content ?? data.content ?? '');

              const isSecretObject =
                typeof data !== 'string' &&
                [data.seed, data.private_key, data.walletConnectURI].some(
                  Boolean,
                );
              if (
                isSecretObject ||
                isSecretRecoveryPhraseOrPrivateKey(scannedContent)
              ) {
                reject(
                  rpcErrors.invalidInput(
                    SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE,
                  ),
                );
                return;
              }

              if (
                typeof pattern === 'string' &&
                !regex.exec(pattern, scannedContent)
              ) {
                reject(
                  rpcErrors.internal({
                    message: 'NO_REGEX_MATCH',
                    data: scannedContent,
                  }),
                );
                return;
              }

              const targetAddress =
                typeof data === 'string' ? undefined : data.target_address;
              if (
                targetAddress !== undefined &&
                !regex.walletAddress.test(targetAddress)
              ) {
                reject(
                  rpcErrors.internal({
                    message: 'INVALID_ETHEREUM_ADDRESS',
                    data: targetAddress,
                  }),
                );
                return;
              }

              res.result = targetAddress ?? scannedContent;
              resolve();
            },
            onScanError: (error: string) => {
              if (error === AppConstants.QR_SCANNER.SENSITIVE_CONTENT_ERROR) {
                reject(
                  rpcErrors.invalidInput(
                    SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE,
                  ),
                );
                return;
              }
              reject(
                error === SCAN_QR_CODE_USER_CANCELLED
                  ? providerErrors.userRejectedRequest()
                  : rpcErrors.internal(error),
              );
            },
          });
        });
      },

      wallet_watchAsset: async () =>
        RPCMethods.wallet_watchAsset({
          req,
          res,
          hostname,
          checkTabActive,
          pageMeta: {
            url: url.current,
            title: title.current,
            icon: icon.current,
            channelId,
            analytics: {
              request_source: getSource(),
              request_platform: analytics?.platform,
              ...withRemoteSessionId(analytics),
            },
          },
        }),

      /**
       * This method is used by the inpage provider or sdk to get its state on
       * initialization.
       */
      metamask_getProviderState: async () => {
        const accounts = getPermittedAccounts(origin);
        res.result = {
          ...(await getProviderState(origin, req.networkClientId)),
          accounts,
        };
      },

      /**
       * This method is sent by the window.web3 shim. It can be used to
       * record web3 shim usage metrics. These metrics are already collected
       * in the extension, and can optionally be added to mobile as well.
       *
       * For now, we need to respond to this method to not throw errors on
       * the page, and we implement it as a no-op.
       */
      metamask_logWeb3ShimUsage: () => (res.result = null),
      wallet_addEthereumChain: () => {
        checkTabActive();
        return RPCMethods.wallet_addEthereumChain({
          req,
          res,
          requestUserApproval,
          analytics: {
            request_source: getSource(),
            request_platform: analytics?.platform,
            ...withRemoteSessionId(analytics),
          },
          hooks,
        });
      },

      wallet_switchEthereumChain: () => {
        checkTabActive();
        return RPCMethods.wallet_switchEthereumChain({
          req,
          res,
          analytics: {
            request_source: getSource(),
            request_platform: analytics?.platform,
            ...withRemoteSessionId(analytics),
          },
          hooks,
        });
      },
    };

    const blockRefIndex = blockTagParamIndex(req);
    if (blockRefIndex) {
      const blockRef = req.params?.[blockRefIndex];
      // omitted blockRef implies "latest"
      if (blockRef === undefined) {
        req.params[blockRefIndex] = 'latest';
      }
    }

    if (!rpcMethods[req.method]) {
      return next();
    }

    const isWhiteListedMethod = isWhitelistedRPC(req.method);

    try {
      isWhiteListedMethod &&
        store.dispatch(setEventStage(req.method, RPCStageTypes.REQUEST_SEND));
      await rpcMethods[req.method]();

      isWhiteListedMethod &&
        store.dispatch(setEventStage(req.method, RPCStageTypes.COMPLETE));
    } catch (error: unknown) {
      isWhiteListedMethod &&
        store.dispatch(setEventStageError(req.method, error));
      throw error;
    }
  });
};
export default getRpcMethodMiddleware;
