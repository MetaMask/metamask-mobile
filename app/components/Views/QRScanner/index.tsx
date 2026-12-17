/* eslint @typescript-eslint/no-var-requires: "off" */
/* eslint @typescript-eslint/no-require-imports: "off" */

'use strict';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { parse } from 'eth-url-parser';
import React, { useCallback, useRef, useEffect, useState } from 'react';
import { Alert, DeviceEventEmitter, Image, View, Linking } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCodeScanner,
  Code,
} from 'react-native-vision-camera';
import {
  FontWeight,
  HeaderStandard,
  IconColor,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { PROTOCOLS } from '../../../constants/deeplinks';
import Routes from '../../../constants/navigation/Routes';
import {
  MM_SDK_DEEPLINK,
  MM_WALLETCONNECT_DEEPLINK,
} from '../../../constants/urls';
import AppConstants from '../../../core/AppConstants';
import { isMetaMaskUniversalLink } from '../../../core/DeeplinkManager/util/deeplinks';
import SharedDeeplinkManager from '../../../core/DeeplinkManager/DeeplinkManager';
import handleBrowserUrl from '../../../core/DeeplinkManager/handlers/intent/handleBrowserUrl';
import Engine from '../../../core/Engine';
import type { EngineContext } from '../../../core/Engine/types';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useSendNavigation } from '../confirmations/hooks/useSendNavigation';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { InitSendLocation } from '../confirmations/constants/send';
import { isValidAddressInputViaQRCode } from '../../../util/address';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { derivePredefinedRecipientParams } from '../confirmations/utils/address';
import { getURLProtocol } from '../../../util/general';
import {
  failedSeedPhraseRequirements,
  isSecretRecoveryPhraseOrPrivateKey,
  isValidMnemonic,
} from '../../../util/validators';
import createStyles from './styles';
import { useTheme } from '../../../util/theme';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { ScanSuccess, StartScan } from '../QRTabSwitcher';
import SDKConnectV2 from '../../../core/SDKConnectV2';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { ChainType } from '../confirmations/utils/send';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { QRType, QRScannerEventProperties, ScanResult } from './constants';
import { getQRType } from './utils';
import {
  ADD_DEVICE_QR_DETECTED_DELAY_MS,
  AddDeviceScannerUiState,
  classifyAddDeviceScanContent,
} from './addDeviceScannerUtils';
import { useQrScannerCameraPermission } from './useQrScannerCameraPermission';
import AddDeviceScannerRecovery, {
  AddDeviceScannerPermissionDenied,
} from './AddDeviceScannerRecovery';
import { EXTENSION_ACCOUNT_SYNC_CONNECTION_FAILED_EVENT } from '../../../core/ExtensionAccountSync/types';
import {
  QrSyncOperations,
  QrSyncSurfaces,
  QrSyncTelemetrySources,
  reportQrSyncFailure,
} from '../../../core/QrSync/qrSyncTelemetry';
import { QrSyncErrorCodes } from '../../../core/QrSync/types';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const ADD_DEVICE_ERROR_STATES = new Set<AddDeviceScannerUiState>([
  AddDeviceScannerUiState.InvalidQr,
  AddDeviceScannerUiState.ExpiredQr,
  AddDeviceScannerUiState.ConnectionFailed,
  AddDeviceScannerUiState.CameraError,
]);

const frameImage = require('../../../images/frame.png'); // eslint-disable-line import-x/no-commonjs

/**
 * View that wraps the QR code scanner screen
 */
const QRScanner = ({
  onScanSuccess,
  onScanError,
  onStartScan,
  origin,
  requesterName,
  shouldDismissOnScan = true,
}: {
  onScanSuccess: (data: ScanSuccess, content?: string) => void;
  onStartScan?: (data: StartScan) => Promise<void>;
  onScanError?: (error: string) => void;
  origin?: string;
  requesterName?: string;
  shouldDismissOnScan?: boolean;
}) => {
  const navigation = useNavigation<AppNavigationProp>();

  const mountedRef = useRef<boolean>(true);
  const shouldReadBarCodeRef = useRef<boolean>(true);
  const [isMounted, setIsMounted] = useState(true);
  const [isCameraActive, setIsCameraActive] = useState(true);
  const [addDeviceScannerUiState, setAddDeviceScannerUiState] =
    useState<AddDeviceScannerUiState>(AddDeviceScannerUiState.Searching);

  const isAddDeviceScanner = origin === Routes.ONBOARDING.ADD_DEVICE_TO_WALLET;
  const isDappRequest = origin === AppConstants.QR_SCANNER.ORIGIN_DAPP_REQUEST;

  const setMounted = useCallback((mounted: boolean) => {
    mountedRef.current = mounted;
    setIsMounted(mounted);
  }, []);
  const markUnmounted = useCallback(() => setMounted(false), [setMounted]);

  const cameraDevice = useCameraDevice('back');
  const { hasPermission, permissionCheckCompleted } =
    useQrScannerCameraPermission({
      isActive: isCameraActive,
      recheckPermissionOnForeground: isAddDeviceScanner,
    });

  const { navigateToSendPage } = useSendNavigation();

  const theme = useTheme();
  const styles = createStyles(theme);
  const { trackEvent, createEventBuilder } = useAnalytics();

  const hasTrackedScannerOpened = useRef(false);

  const resetAddDeviceScanning = useCallback(() => {
    setAddDeviceScannerUiState(AddDeviceScannerUiState.Searching);
    shouldReadBarCodeRef.current = true;
    setIsCameraActive(true);
  }, []);

  useEffect(() => {
    if (!isAddDeviceScanner) {
      return undefined;
    }

    const subscription = DeviceEventEmitter.addListener(
      EXTENSION_ACCOUNT_SYNC_CONNECTION_FAILED_EVENT,
      () => {
        setAddDeviceScannerUiState(AddDeviceScannerUiState.ConnectionFailed);
        shouldReadBarCodeRef.current = false;
        setIsCameraActive(false);
      },
    );

    return () => subscription.remove();
  }, [isAddDeviceScanner]);

  useFocusEffect(
    useCallback(() => {
      setMounted(true);
      shouldReadBarCodeRef.current = true;
      setIsCameraActive(true);

      return () => {
        markUnmounted();
        shouldReadBarCodeRef.current = false;
        setIsCameraActive(false);
      };
    }, [setMounted, markUnmounted]),
  );
  useEffect(() => {
    if (
      permissionCheckCompleted &&
      hasPermission &&
      cameraDevice &&
      !hasTrackedScannerOpened.current
    ) {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.QR_SCANNER_OPENED).build(),
      );
      hasTrackedScannerOpened.current = true;
    }
  }, [
    permissionCheckCompleted,
    hasPermission,
    cameraDevice,
    trackEvent,
    createEventBuilder,
  ]);

  const end = useCallback(() => {
    markUnmounted();
    shouldReadBarCodeRef.current = false;
    setIsCameraActive(false);
    if (shouldDismissOnScan) {
      navigation.goBack();
    }
  }, [navigation, shouldDismissOnScan, markUnmounted]);

  const closeCameraNotAvailable = useCallback(() => {
    onScanError?.('USER_CANCELLED');
    navigation.goBack();
  }, [navigation, onScanError]);

  const showAlertForInvalidAddress = () => {
    Alert.alert(
      strings('qr_scanner.unrecognized_address_qr_code_title'),
      strings('qr_scanner.unrecognized_address_qr_code_desc'),
      [
        {
          text: strings('qr_scanner.ok'),
          onPress: () => null,
          style: 'default',
        },
      ],
    );
  };

  const showAlertForURLRedirection = useCallback(
    (url: string): Promise<boolean> =>
      new Promise((resolve) => {
        markUnmounted();
        navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
          screen: Routes.MODAL.MODAL_CONFIRMATION,
          params: {
            onConfirm: () => resolve(true),
            onCancel: () => resolve(false),
            cancelLabel: strings('qr_scanner.cancel'),
            confirmLabel: strings('qr_scanner.continue'),
            isDanger: false,
            title: strings('qr_scanner.url_redirection_alert_title'),
            description: `${url}\n${strings(
              'qr_scanner.url_redirection_alert_desc',
            )}`,
          },
        });
      }),
    [navigation, markUnmounted],
  );

  const onBarCodeRead = useCallback(
    async (codes: Code[]) => {
      // Early exit if no codes detected
      if (!codes.length) return;

      /**
       * Barcode read triggers multiple times
       * shouldReadBarCodeRef controls how often the logic below runs
       * Think of this as a allow or disallow bar code reading
       */
      if (!shouldReadBarCodeRef.current || !mountedRef.current) {
        return;
      }

      const response = { data: codes[0].value };
      let content = response.data;

      if (!content) {
        return;
      }

      // Must run before any other handling so a site never receives a
      // recovery phrase or private key, whatever else the content matches.
      if (isDappRequest && isSecretRecoveryPhraseOrPrivateKey(content)) {
        end();
        Alert.alert(
          strings('qr_scanner.sensitive_content_title'),
          strings('qr_scanner.sensitive_content_desc'),
        );
        onScanError?.(AppConstants.QR_SCANNER.SENSITIVE_CONTENT_ERROR);
        return;
      }

      const addDeviceDeeplink = content;

      if (isAddDeviceScanner) {
        const classification = classifyAddDeviceScanContent(content);

        if (classification !== 'valid') {
          shouldReadBarCodeRef.current = false;
          setIsCameraActive(false);
          if (classification === 'invalid') {
            reportQrSyncFailure(
              new Error('Add-device QR scan classified as invalid'),
              {
                surface: QrSyncSurfaces.SCANNER,
                operation: QrSyncOperations.CLASSIFY_SCAN_CONTENT,
                errorCode: QrSyncErrorCodes.INVALID_PAYLOAD,
                source: QrSyncTelemetrySources.QR_SCANNER_ADD_DEVICE,
              },
            );
          }
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.UNRECOGNIZED_QR_CODE,
              })
              .build(),
          );
          setAddDeviceScannerUiState(
            classification === 'expired'
              ? AddDeviceScannerUiState.ExpiredQr
              : AddDeviceScannerUiState.InvalidQr,
          );
          return;
        }

        shouldReadBarCodeRef.current = false;
        setAddDeviceScannerUiState(AddDeviceScannerUiState.Detected);
        trackEvent(
          createEventBuilder(MetaMetricsEvents.QR_SCANNED)
            .addProperties({
              [QRScannerEventProperties.SCAN_SUCCESS]: true,
              [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
              [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
            })
            .build(),
        );

        await sleep(ADD_DEVICE_QR_DETECTED_DELAY_MS);

        if (!mountedRef.current) {
          return;
        }

        end();
        onScanSuccess({ content: addDeviceDeeplink }, addDeviceDeeplink);
        return;
      }

      if (
        origin === Routes.SEND_FLOW.SEND_TO ||
        origin === Routes.SETTINGS.CONTACT_FORM
      ) {
        if (!isValidAddressInputViaQRCode(content)) {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.INVALID_ADDRESS_FORMAT,
              })
              .build(),
          );
          showAlertForInvalidAddress();
          end();
          return;
        }
      }

      if (SDKConnectV2.isMwpDeeplink(response.data)) {
        // SDKConnectV2 handles the connection entirely internally (establishes WebSocket, etc.)
        // and bypasses the standard deeplink saga flow. We don't call onScanSuccess here because
        // parent components don't need to be notified.
        // See: app/core/DeeplinkManager/Handlers/handleDeeplink.ts for details.
        shouldReadBarCodeRef.current = false;
        trackEvent(
          createEventBuilder(MetaMetricsEvents.QR_SCANNED)
            .addProperties({
              [QRScannerEventProperties.SCAN_SUCCESS]: true,
              [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
              [QRScannerEventProperties.SCAN_RESULT]:
                ScanResult.DEEPLINK_HANDLED,
            })
            .build(),
        );

        SDKConnectV2.handleMwpDeeplink(response.data);
        end();
        return;
      }

      // MetaMask universal links (metamask.app.link, link.metamask.io, etc.)
      // must be handled in-app via DeeplinkManager, not opened externally.
      // On iOS, calling Linking.openURL() with a universal link that belongs to
      // the already-foregrounded app causes Safari to open instead, which then
      // redirects to the App Store — leaving the user stuck.
      //
      // We intentionally use isMetaMaskUniversalLink (host-only check) rather
      // than isInternalDeepLink here, because custom-scheme URLs (ethereum:,
      // dapp:, metamask:) have their own dedicated handling paths below that
      // include wallet-lock verification and URL redirect confirmation.
      if (isMetaMaskUniversalLink(content)) {
        shouldReadBarCodeRef.current = false;

        const handledByDeeplink = await SharedDeeplinkManager.parse(content, {
          origin: AppConstants.DEEPLINKS.ORIGIN_QR_CODE,
          onHandled: () => {
            const stackNavigation = navigation as {
              pop?: (count: number) => void;
            };
            stackNavigation.pop?.(2);
          },
        });

        if (handledByDeeplink) {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.DEEPLINK_HANDLED,
              })
              .build(),
          );
          markUnmounted();
          return;
        }

        trackEvent(
          createEventBuilder(MetaMetricsEvents.QR_SCANNED)
            .addProperties({
              [QRScannerEventProperties.SCAN_SUCCESS]: false,
              [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
              [QRScannerEventProperties.SCAN_RESULT]:
                ScanResult.UNRECOGNIZED_QR_CODE,
            })
            .build(),
        );
        end();
        return;
      }

      const contentProtocol = getURLProtocol(content);
      const isWalletConnect = content.startsWith(MM_WALLETCONNECT_DEEPLINK);
      const isSDK = content.startsWith(MM_SDK_DEEPLINK);
      if (
        (contentProtocol === PROTOCOLS.HTTP ||
          contentProtocol === PROTOCOLS.HTTPS ||
          contentProtocol === PROTOCOLS.DAPP) &&
        !isWalletConnect &&
        !isSDK
      ) {
        if (contentProtocol === PROTOCOLS.DAPP) {
          content = content.replace(PROTOCOLS.DAPP, PROTOCOLS.HTTPS);
        }
        const redirect = await showAlertForURLRedirection(content);

        if (!redirect) {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: QRType.URL,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.URL_NAVIGATION_CANCELLED,
              })
              .build(),
          );
          navigation.goBack();
          return;
        }
        // User confirmed URL redirection - track as successful URL scan
        trackEvent(
          createEventBuilder(MetaMetricsEvents.QR_SCANNED)
            .addProperties({
              [QRScannerEventProperties.SCAN_SUCCESS]: true,
              [QRScannerEventProperties.QR_TYPE]: QRType.URL,
              [QRScannerEventProperties.SCAN_RESULT]:
                ScanResult.URL_NAVIGATION_CONFIRMED,
            })
            .build(),
        );
        // Open generic HTTP(S) URLs in the in-app browser. Linking.openURL
        // re-enters DeeplinkManager, which treats non-MetaMask hosts as
        // INVALID and shows "This page doesn't exist".
        handleBrowserUrl({ url: content });
        end();
        return;
      }

      let data = {};

      if (content.split('metamask-sync:').length > 1) {
        shouldReadBarCodeRef.current = false;
        data = { content };
        if (onStartScan) {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.DEEPLINK_HANDLED,
              })
              .build(),
          );
          onStartScan(data).then(() => {
            onScanSuccess(data);
          });
          markUnmounted();
        } else {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.UNRECOGNIZED_QR_CODE,
              })
              .build(),
          );
          Alert.alert(
            strings('qr_scanner.error'),
            strings('qr_scanner.attempting_sync_from_wallet_error'),
          );
          markUnmounted();
        }
      } else {
        if (origin === Routes.ONBOARDING.ADD_DEVICE_TO_WALLET) {
          shouldReadBarCodeRef.current = false;
          data = { content };
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
              })
              .build(),
          );
          end();
          onScanSuccess(data, content);
          return;
        }

        if (
          !failedSeedPhraseRequirements(content) &&
          isValidMnemonic(content)
        ) {
          shouldReadBarCodeRef.current = false;
          data = { seed: content };
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.SEED_PHRASE,
                [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
              })
              .build(),
          );
          end();
          onScanSuccess(data, content);
          return;
        }
        // Check if wallet is unlocked before processing other scan types
        const { KeyringController } = Engine.context as EngineContext;
        const isUnlocked = KeyringController.isUnlocked();

        if (!isUnlocked) {
          const qrType = getQRType(content, origin);
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: qrType,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.WALLET_LOCKED,
              })
              .build(),
          );
          end();
          Alert.alert(
            strings('qr_scanner.error'),
            strings('qr_scanner.attempting_to_scan_with_wallet_locked'),
          );
          return;
        }

        let addressToValidate = content;
        const hasEthereumProtocol =
          content.split(`${PROTOCOLS.ETHEREUM}:`).length > 1;

        let isEthereumUrl = false;
        if (hasEthereumProtocol) {
          try {
            const parsed = parse(content);
            if (!parsed.function_name) {
              isEthereumUrl = true;
              addressToValidate = parsed.target_address;
            }
          } catch {
            isEthereumUrl = false;
          }
        }

        const predefinedRecipient =
          derivePredefinedRecipientParams(addressToValidate);

        if (predefinedRecipient || isEthereumUrl) {
          shouldReadBarCodeRef.current = false;
          setIsCameraActive(false);

          // Handle callback-based origins (ContactForm, SendTo)
          // These origins expect onScanSuccess() with target_address instead of navigation
          if (
            origin === Routes.SEND_FLOW.SEND_TO ||
            origin === Routes.SETTINGS.CONTACT_FORM
          ) {
            trackEvent(
              createEventBuilder(MetaMetricsEvents.QR_SCANNED)
                .addProperties({
                  [QRScannerEventProperties.SCAN_SUCCESS]: true,
                  [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                  [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
                })
                .build(),
            );
            end();
            onScanSuccess({ target_address: addressToValidate }, content);
            return;
          }

          // Handle non-EVM addresses (e.g. Solana, Bitcoin)
          if (
            predefinedRecipient &&
            predefinedRecipient.chainType !== ChainType.EVM
          ) {
            trackEvent(
              createEventBuilder(MetaMetricsEvents.QR_SCANNED)
                .addProperties({
                  [QRScannerEventProperties.SCAN_SUCCESS]: true,
                  [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                  [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
                })
                .build(),
            );
            end();
            setTimeout(() => {
              navigateToSendPage({
                location: InitSendLocation.QRScanner,
                predefinedRecipient,
              });
            }, 0);
            return;
          }

          // Handle EVM addresses
          if (
            predefinedRecipient &&
            predefinedRecipient.chainType === ChainType.EVM
          ) {
            trackEvent(
              createEventBuilder(MetaMetricsEvents.QR_SCANNED)
                .addProperties({
                  [QRScannerEventProperties.SCAN_SUCCESS]: true,
                  [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                  [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
                })
                .build(),
            );

            end();

            setTimeout(() => {
              navigateToSendPage({
                location: InitSendLocation.QRScanner,
                predefinedRecipient,
              });
            }, 0);

            return;
          }

          // Fallback for unknown chain types
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.ADDRESS_TYPE_NOT_SUPPORTED,
              })
              .build(),
          );
          showAlertForInvalidAddress();
          end();
          return;
        }

        const handledByDeeplink = await SharedDeeplinkManager.parse(content, {
          origin: AppConstants.DEEPLINKS.ORIGIN_QR_CODE,
          onHandled: () => {
            const stackNavigation = navigation as {
              pop?: (count: number) => void;
            };
            stackNavigation.pop?.(2);
          },
        });

        if (handledByDeeplink) {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.DEEPLINK,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.DEEPLINK_HANDLED,
              })
              .build(),
          );
          markUnmounted();
          return;
        }

        // I can't be handled by deeplinks, checking other options
        if (
          content.length === 64 ||
          (content.substring(0, 2).toLowerCase() === '0x' &&
            content.length === 66)
        ) {
          shouldReadBarCodeRef.current = false;
          data = {
            private_key: content.length === 64 ? content : content.substring(2),
          };
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.PRIVATE_KEY,
                [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
              })
              .build(),
          );
        } else if (content.substring(0, 2).toLowerCase() === '0x') {
          shouldReadBarCodeRef.current = false;
          data = { target_address: content, action: 'send-eth' };
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.SEND_FLOW,
                [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
              })
              .build(),
          );
        } else if (content.split('wc:').length > 1) {
          shouldReadBarCodeRef.current = false;
          data = { walletConnectURI: content };
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: true,
                [QRScannerEventProperties.QR_TYPE]: QRType.WALLET_CONNECT,
                [QRScannerEventProperties.SCAN_RESULT]: ScanResult.COMPLETED,
              })
              .build(),
          );
        } else {
          // EIP-945 allows scanning arbitrary data
          data = content;
          const qrType = getQRType(content, origin, data as ScanSuccess);
          trackEvent(
            createEventBuilder(MetaMetricsEvents.QR_SCANNED)
              .addProperties({
                [QRScannerEventProperties.SCAN_SUCCESS]: false,
                [QRScannerEventProperties.QR_TYPE]: qrType,
                [QRScannerEventProperties.SCAN_RESULT]:
                  ScanResult.UNRECOGNIZED_QR_CODE,
              })
              .build(),
          );
        }
        onScanSuccess(data, content);
      }

      end();
    },
    [
      origin,
      isAddDeviceScanner,
      isDappRequest,
      end,
      markUnmounted,
      showAlertForURLRedirection,
      navigation,
      onStartScan,
      onScanSuccess,
      onScanError,
      navigateToSendPage,
      trackEvent,
      createEventBuilder,
    ],
  );

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: onBarCodeRead,
  });

  const showCameraNotAuthorizedAlert = useCallback(() => {
    Alert.alert(
      strings('qr_scanner.not_allowed_error_title'),
      strings('qr_scanner.not_allowed_error_desc'),
      [
        {
          text: strings('qr_scanner.open_settings'),
          onPress: () => Linking.openSettings(),
        },
        {
          text: strings('qr_scanner.cancel'),
          style: 'cancel',
        },
      ],
    );
  }, []);

  useEffect(() => {
    if (isAddDeviceScanner || !permissionCheckCompleted || hasPermission) {
      return;
    }

    navigation.goBack();
    setTimeout(() => {
      showCameraNotAuthorizedAlert();
    }, 0);
  }, [
    hasPermission,
    isAddDeviceScanner,
    navigation,
    permissionCheckCompleted,
    showCameraNotAuthorizedAlert,
  ]);

  const getScannerOverlayLabel = useCallback(() => {
    if (isAddDeviceScanner) {
      if (addDeviceScannerUiState === AddDeviceScannerUiState.Detected) {
        return strings('app_settings.add_device.scanner.detected_label');
      }

      return strings('app_settings.add_device.scanner.searching_label');
    }

    return strings('qr_scanner.label');
  }, [addDeviceScannerUiState, isAddDeviceScanner]);

  const onError = useCallback(
    (error: Error) => {
      // Add-device must stay on the scanner after a permission grant. A
      // transient Camera onError used to goBack and drop the user to
      // welcome/home.
      if (isAddDeviceScanner) {
        reportQrSyncFailure(error, {
          surface: QrSyncSurfaces.SCANNER,
          operation: QrSyncOperations.CAMERA_ERROR,
          source: QrSyncTelemetrySources.QR_SCANNER_ADD_DEVICE,
        });
        shouldReadBarCodeRef.current = false;
        setIsCameraActive(false);
        setAddDeviceScannerUiState(AddDeviceScannerUiState.CameraError);
        return;
      }

      navigation.goBack();
      setTimeout(() => {
        if (onScanError && error) {
          onScanError(error.message);
        }
      }, 0);
    },
    [isAddDeviceScanner, onScanError, navigation],
  );

  if (isAddDeviceScanner && permissionCheckCompleted && !hasPermission) {
    return (
      <View style={styles.container}>
        <AddDeviceScannerPermissionDenied />
      </View>
    );
  }

  if (permissionCheckCompleted && !hasPermission) {
    return null;
  }

  // Don't render anything if permission check is not completed yet
  if (!permissionCheckCompleted) {
    return null;
  }

  if (!cameraDevice) {
    return (
      <View style={[styles.container, styles.cameraNotAvailableContainer]}>
        <HeaderStandard
          style={styles.cameraNotAvailableHeader}
          onClose={closeCameraNotAvailable}
          closeButtonProps={{
            testID: 'qr-scanner-camera-not-available-close-button',
            accessibilityLabel: strings('qr_scanner.cancel'),
            iconProps: { color: IconColor.IconInverse },
          }}
        />
        <Text
          variant={TextVariant.BodyLg}
          fontWeight={FontWeight.Medium}
          style={styles.cameraNotAvailableText}
        >
          {strings('qr_scanner.camera_not_available')}
        </Text>
      </View>
    );
  }

  if (
    isAddDeviceScanner &&
    ADD_DEVICE_ERROR_STATES.has(addDeviceScannerUiState)
  ) {
    return (
      <View style={styles.container}>
        <AddDeviceScannerRecovery
          state={addDeviceScannerUiState}
          onTryAgain={resetAddDeviceScanning}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={styles.preview}
        device={cameraDevice}
        isActive={isMounted && isCameraActive}
        codeScanner={codeScanner}
        torch="off"
        onError={onError}
      />
      <View style={styles.overlayContainerColumn}>
        <View style={styles.overlay} />
        <View style={styles.overlayContainerRow}>
          {isDappRequest ? (
            <View style={styles.requesterLabel}>
              <Text
                variant={TextVariant.BodyLg}
                fontWeight={FontWeight.Medium}
                style={styles.requesterLabelText}
              >
                {strings('qr_scanner.requested_by')}
              </Text>
              {/* Truncate from the start so the registrable domain stays visible. */}
              <Text
                variant={TextVariant.BodyLg}
                fontWeight={FontWeight.Medium}
                style={styles.requesterLabelText}
                numberOfLines={1}
                ellipsizeMode="head"
              >
                {requesterName ?? strings('confirm.label.external_app')}
              </Text>
            </View>
          ) : (
            <Text
              variant={TextVariant.BodyLg}
              fontWeight={FontWeight.Medium}
              style={styles.overlayText}
            >
              {getScannerOverlayLabel()}
            </Text>
          )}
          <View style={styles.overlay} />
          <Image source={frameImage} style={styles.frame} />
          <View style={styles.overlay} />
        </View>
        <View style={styles.overlay} />
      </View>
    </View>
  );
};

export default QRScanner;
