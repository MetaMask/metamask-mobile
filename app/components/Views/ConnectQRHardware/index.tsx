import React, {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { CommonActions } from '@react-navigation/native';
import Engine from '../../../core/Engine';
import AnimatedQRScannerModal from '../../UI/QRHardware/AnimatedQRScanner';
import AccountSelector from '../../UI/HardwareWallet/AccountSelector';
import ConnectQRInstruction from './Instruction';
import Icon from 'react-native-vector-icons/FontAwesome';
import BlockingActionModal from '../../UI/BlockingActionModal';
import { strings } from '../../../../locales/i18n';
import { UR } from '@ngraveio/bc-ur';
import Alert, { AlertType } from '../../Base/Alert';
import { MetaMetricsEvents } from '../../../core/Analytics';

import { useTheme } from '../../../util/theme';
import { fontStyles } from '../../../styles/common';
import Logger from '../../../util/Logger';
import { removeAccountsFromPermissions } from '../../../core/Permissions';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import ExtendedKeyringTypes, {
  HardwareDeviceTypes,
} from '../../../constants/keyringTypes';
import { ThemeColors } from '@metamask/design-tokens';
import { QrScanRequestType } from '@metamask/eth-qr-keyring';
import { withQrKeyring } from '../../../core/QrKeyring/QrKeyring';
import { getChecksumAddress } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { getConnectedDevicesCount } from '../../../core/HardwareWallets/analytics';
import { ConnectQRHardwareSelectorsIDs } from './ConnectQRHardware.testIds';
import { useHardwareWallet } from '../../../core/HardwareWallet/contexts/HardwareWalletContext';
import { HardwareWalletType } from '@metamask/hw-wallet-sdk';
import { useQrScanErrorForwarding } from '../../../core/HardwareWallet/hooks/useQrScanErrorForwarding';
import Routes from '../../../constants/navigation/Routes';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';

interface IConnectQRHardwareProps {
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  navigation: any;
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  route?: any;
}

const SAFE_AREA_EDGES: Edge[] = ['left', 'right'];

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      flexDirection: 'column',
      alignItems: 'center',
    },
    header: {
      // Override HeaderStandard's default `px-2` (paddingLeft/Right).
      // `paddingHorizontal` does not win over those keys in RN style flatten.
      paddingLeft: 16,
      paddingRight: 16,
      alignItems: 'center',
    },
    qrcode: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    error: {
      ...fontStyles.normal,
      fontSize: 14,
      color: colors.error.default,
    },
    text: {
      color: colors.text.default,
      fontSize: 14,
      ...fontStyles.normal,
    },
  });

const ConnectQRHardware = ({ navigation, route }: IConnectQRHardwareProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { colors } = useTheme();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { setTargetWalletType, setQrScanRetryHandler } = useHardwareWallet();
  const styles = createStyles(colors);
  const hideMarketingContent = route?.params?.hideMarketingContent ?? false;

  const [isScanning, setIsScanning] = useState(false);

  const KeyringController = useMemo(() => Engine.context.KeyringController, []);

  const [blockingModalVisible, setBlockingModalVisible] = useState(false);
  const [accounts, setAccounts] = useState<
    { address: string; index: number; balance: string }[]
  >([]);
  const [errorMsg, setErrorMsg] = useState('');
  const resetError = useCallback(() => {
    setErrorMsg('');
  }, []);

  const [existingAccounts, setExistingAccounts] = useState<string[]>([]);
  const safeAreaEdges = SAFE_AREA_EDGES;

  useEffect(() => {
    setTargetWalletType(HardwareWalletType.Qr);
    setQrScanRetryHandler?.(() => {
      setIsScanning(true);
    });

    return () => {
      setQrScanRetryHandler?.(null);
    };
  }, [setQrScanRetryHandler, setTargetWalletType]);

  useEffect(() => {
    void KeyringController.getAccounts().then((value: string[]) => {
      setExistingAccounts(value);
    });
  }, [KeyringController]);

  const onConnectHardware = async () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.HARDWARE_WALLET_CONTINUE_CONNECTION)
        .addProperties({
          device_type: HardwareDeviceTypes.QR,
        })
        .build(),
    );
    resetError();
    try {
      setIsScanning(true);
      const firstAccountsPage = await withQrKeyring(({ keyring }) =>
        keyring.getFirstPage(),
      );
      setAccounts(
        // TODO: Add `balance` to the QR Keyring accounts or remove it from the expected type
        firstAccountsPage.map((account) => ({ ...account, balance: '0x0' })),
      );
      const deviceName = await withQrKeyring(
        async ({ keyring }) => await keyring.getName(),
      );
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.HARDWARE_WALLET_ACCOUNT_SELECTOR_OPEN,
        )
          .addProperties({
            device_type: HardwareDeviceTypes.QR,
            device_model: deviceName,
          })
          .build(),
      );
    } finally {
      setIsScanning(false);
    }
  };

  const onScanSuccess = useCallback(
    async (ur: UR) => {
      setIsScanning(false);
      Engine.getQrKeyringScanner().resolvePendingScan({
        type: ur.type,
        cbor: ur.cbor.toString('hex'),
      });
      resetError();
    },
    [resetError],
  );

  const onScanError = useCallback(async (error: string) => {
    setErrorMsg(error);
    Engine.getQrKeyringScanner().rejectPendingScan(new Error(error));
  }, []);

  const hideScanner = useCallback(() => {
    setIsScanning(false);
  }, []);
  const { onQRHardwareScanError, handleScannerModalHide } =
    useQrScanErrorForwarding({ hideScanner });

  const cancelScan = useCallback(() => {
    Engine.getQrKeyringScanner().rejectPendingScan(new Error('Scan cancelled'));
  }, []);

  const nextPage = useCallback(async () => {
    resetError();
    const nextAccountsPage = await withQrKeyring(async ({ keyring }) =>
      keyring.getNextPage(),
    );
    setAccounts(
      // TODO: Add `balance` to the QR Keyring accounts or remove it from the expected type
      nextAccountsPage.map((account) => ({ ...account, balance: '0x0' })),
    );
  }, [resetError]);

  const prevPage = useCallback(async () => {
    resetError();
    const previousAccountsPage = await withQrKeyring(async ({ keyring }) =>
      keyring.getPreviousPage(),
    );
    setAccounts(
      // TODO: Add `balance` to the QR Keyring accounts or remove it from the expected type
      previousAccountsPage.map((account) => ({
        ...account,
        balance: '0x0',
      })),
    );
  }, [resetError]);

  const onCheck = useCallback(() => {
    resetError();
  }, [resetError]);

  const onUnlock = useCallback(
    async (accountIndexs: number[]) => {
      resetError();
      setBlockingModalVisible(true);
      try {
        const accountToSelect = await withQrKeyring(async ({ keyring }) => {
          let lastAccount: string | undefined;
          const isAccountMode = keyring.getMode() === 'account';
          for (const index of accountIndexs) {
            const [newAccount] = isAccountMode
              ? await keyring.createAccounts({
                  type: 'custom',
                  entropySource: keyring.entropySource,
                  addressIndex: index,
                })
              : await keyring.createAccounts({
                  type: 'bip44:derive-index',
                  entropySource: keyring.entropySource,
                  groupIndex: index,
                });
            lastAccount = newAccount?.address;
          }
          return lastAccount;
        });
        const deviceName = await withQrKeyring(
          async ({ keyring }) => await keyring.getName(),
        );
        trackEvent(
          createEventBuilder(MetaMetricsEvents.HARDWARE_WALLET_ADD_ACCOUNT)
            .addProperties({
              device_type: HardwareDeviceTypes.QR,
              device_model: deviceName,
              hd_path: null,
              connected_device_count: (
                await getConnectedDevicesCount()
              ).toString(),
            })
            .build(),
        );

        if (accountToSelect) {
          Engine.setSelectedAddress(accountToSelect);
        }
      } catch (err) {
        Logger.log('Error: Connecting QR hardware wallet', err);
      }
      setBlockingModalVisible(false);
      navigation.pop(2);
    },
    [createEventBuilder, navigation, resetError, trackEvent],
  );

  const onForget = useCallback(async () => {
    resetError();
    setBlockingModalVisible(true);
    try {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.HARDWARE_WALLET_FORGOTTEN)
          .addProperties({
            device_type: HardwareDeviceTypes.QR,
            device_model: HardwareDeviceTypes.QR,
          })
          .build(),
      );

      const remainingAccounts = KeyringController.state.keyrings
        .filter((keyring) => keyring.type !== ExtendedKeyringTypes.qr)
        .flatMap((keyring) => keyring.accounts);

      await withQrKeyring(async ({ keyring }) => {
        try {
          const existingQrAccounts = await keyring.getAccounts();
          // Permissions need to be updated before the hardware wallet is forgotten.
          // This is because `removeAccountsFromPermissions` relies on the account
          // existing in AccountsController in order to resolve a hex address
          // back into CAIP Account Id. Hex addresses are used in
          // `removeAccountsFromPermissions` because too many places in the UI still
          // operate on hex addresses rather than CAIP Account Id.
          removeAccountsFromPermissions(
            existingQrAccounts.map(({ address }) =>
              getChecksumAddress(address as Hex),
            ),
          );
        } catch (err) {
          Logger.log(
            'Error: Removing QR hardware wallet permissions before forget',
            err,
          );
        }
        await keyring.forgetDevice();
      });

      const nextAddress = remainingAccounts[remainingAccounts.length - 1];
      if (nextAddress) {
        try {
          Engine.setSelectedAddress(nextAddress);
        } catch (err) {
          Logger.log(
            'Error: Selecting remaining account after forgetting QR device',
            err,
          );
        }
      }

      // ConnectQRHardware is hosted in a nested native stack that does not
      // contain HomeNav. Reset the parent AppFlow navigator when present.
      const parentNavigation = navigation.getParent?.() ?? navigation;
      parentNavigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: Routes.ONBOARDING.HOME_NAV }],
        }),
      );
    } catch (err) {
      Logger.log('Error: Forgetting QR hardware wallet', err);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBlockingModalVisible(false);
    }
  }, [
    KeyringController.state.keyrings,
    createEventBuilder,
    navigation,
    resetError,
    trackEvent,
  ]);

  const renderAlert = () =>
    errorMsg !== '' ? (
      <Alert type={AlertType.Error} onPress={resetError}>
        <Text style={styles.error}>{errorMsg}</Text>
      </Alert>
    ) : (
      <></>
    );

  return (
    <Fragment>
      <SafeAreaView
        style={styles.container}
        edges={safeAreaEdges}
        testID={ConnectQRHardwareSelectorsIDs.CONTAINER}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          testID={ConnectQRHardwareSelectorsIDs.HEADER}
          className="px-4"
          style={styles.header}
          startAccessory={
            <Icon
              name="qrcode"
              size={42}
              style={styles.qrcode}
              color={colors.text.default}
            />
          }
          onClose={navigation.goBack}
          closeButtonProps={{
            iconProps: { style: { width: 30, height: 30 } },
          }}
        />
        {accounts.length <= 0 ? (
          <ConnectQRInstruction
            onConnect={onConnectHardware}
            renderAlert={renderAlert}
            navigation={navigation}
            hideMarketingContent={hideMarketingContent}
          />
        ) : (
          <>
            {renderAlert()}
            <AccountSelector
              accounts={accounts}
              selectedAccounts={existingAccounts}
              nextPage={nextPage}
              prevPage={prevPage}
              onCheck={onCheck}
              onUnlock={onUnlock}
              onForget={onForget}
              title={strings('connect_qr_hardware.select_accounts')}
            />
          </>
        )}
      </SafeAreaView>
      <AnimatedQRScannerModal
        visible={isScanning}
        purpose={QrScanRequestType.PAIR}
        onScanSuccess={onScanSuccess}
        onScanError={onScanError}
        onQRHardwareScanError={onQRHardwareScanError}
        onModalHideComplete={handleScannerModalHide}
        hideModal={cancelScan}
      />
      <BlockingActionModal modalVisible={blockingModalVisible} isLoadingAction>
        <Text style={styles.text}>{strings('common.please_wait')}</Text>
      </BlockingActionModal>
    </Fragment>
  );
};

export default ConnectQRHardware;
