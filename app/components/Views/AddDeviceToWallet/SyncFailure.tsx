import React, { useCallback, type ReactElement } from 'react';
import { useSelector } from 'react-redux';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Box } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import FooterGlass from '../../../component-library/components-temp/FooterGlass';
import { useHeaderGlassInset } from '../../../component-library/components-temp/HeaderGlass';
import ErrorStateContent from '../../UI/ErrorStateContent';
import { selectQrSyncError } from '../../../selectors/qrSyncController';
import type { QrSyncErrorCode } from '../../../core/QrSync/types';
import { AddDeviceToWalletTestIds } from './AddDeviceToWallet.testIds';

const CANCELED_ERROR_CODES: ReadonlySet<QrSyncErrorCode> = new Set([
  'SYNC_REJECTED',
]);

const OTP_EXPIRED_ERROR_CODES: ReadonlySet<QrSyncErrorCode> = new Set([
  'OTP_EXPIRED',
]);

const SESSION_EXPIRED_ERROR_CODES: ReadonlySet<QrSyncErrorCode> = new Set([
  'SESSION_EXPIRED',
]);

interface SyncFailureProps {
  onBack: () => void;
  onTryAgain: () => void;
}

const SyncFailure = ({
  onBack,
  onTryAgain,
}: SyncFailureProps): ReactElement => {
  const tw = useTailwind();
  const { top: safeAreaTop } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: onHeaderLayout } = useHeaderGlassInset(
    true,
    safeAreaTop,
  );
  const error = useSelector(selectQrSyncError);
  const isCanceled =
    error?.code !== undefined && CANCELED_ERROR_CODES.has(error.code);
  const isOtpExpired =
    error?.code !== undefined && OTP_EXPIRED_ERROR_CODES.has(error.code);
  const isSessionExpired =
    error?.code !== undefined && SESSION_EXPIRED_ERROR_CODES.has(error.code);

  const title = isOtpExpired
    ? strings('app_settings.add_device.verification_code_expired_title')
    : isSessionExpired
      ? strings('app_settings.add_device.scanner.expired_qr_title')
      : isCanceled
        ? strings('app_settings.add_device.extension_cancelled_title')
        : strings('app_settings.add_device.connection_lost_title');
  const description = isOtpExpired
    ? strings('app_settings.add_device.verification_code_expired')
    : isSessionExpired
      ? strings('app_settings.add_device.scanner.expired_qr_description')
      : isCanceled
        ? strings('app_settings.add_device.extension_cancelled_description')
        : strings('app_settings.add_device.connection_lost_description');

  const handleTryAgain = useCallback(() => {
    onTryAgain();
  }, [onTryAgain]);

  const primaryButtonLabel = isOtpExpired
    ? strings('app_settings.add_device.verification_code_expired_button')
    : isSessionExpired
      ? strings('app_settings.add_device.scanner.try_again')
      : strings('app_settings.add_device.extension_cancelled_button');

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={tw.style('flex-1 bg-default')}
      testID={AddDeviceToWalletTestIds.SYNC_FAILURE_SCREEN}
    >
      <HeaderStandardGlass
        backdrop="static"
        onLayout={onHeaderLayout}
        includesTopInset
        onBack={onBack}
        backButtonProps={{
          accessibilityLabel: strings('navigation.back'),
        }}
      />
      <Box
        className="flex-1 justify-center px-4"
        style={tw.style({ marginTop: headerInset })}
      >
        <ErrorStateContent
          title={title}
          description={description}
          titleTestID={AddDeviceToWalletTestIds.SYNC_FAILURE_TITLE}
          descriptionTestID={AddDeviceToWalletTestIds.SYNC_FAILURE_DESCRIPTION}
          illustrationTestID={
            AddDeviceToWalletTestIds.SYNC_FAILURE_ILLUSTRATION
          }
        />
      </Box>
      <FooterGlass
        className="py-2"
        primaryButtonProps={{
          children: primaryButtonLabel,
          onPress: handleTryAgain,
          testID: AddDeviceToWalletTestIds.SYNC_FAILURE_TRY_AGAIN,
        }}
      />
    </SafeAreaView>
  );
};

export default SyncFailure;
