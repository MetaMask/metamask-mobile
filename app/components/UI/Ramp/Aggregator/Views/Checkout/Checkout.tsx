import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { parseUrl } from 'query-string';
import { WebView, WebViewNavigation } from '@metamask/react-native-webview';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { Provider } from '@consensys/on-ramp-sdk';
import { OrderOrderTypeEnum } from '@consensys/on-ramp-sdk/dist/API';
import { useRampSDK, SDK } from '../../sdk';
import {
  addFiatCustomIdData,
  removeFiatCustomIdData,
} from '../../../../../../reducers/fiatOrders';
import { CustomIdData } from '../../../../../../reducers/fiatOrders/types';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../../util/navigation/navUtils';
import { aggregatorOrderToFiatOrder } from '../../orderProcessor/aggregator';
import { createCustomOrderIdData } from '../../orderProcessor/customOrderId';
import ScreenLayout from '../../components/ScreenLayout';
import ErrorView from '../../components/ErrorView';
import ErrorViewWithReporting from '../../components/ErrorViewWithReporting';
import useAnalytics from '../../../hooks/useAnalytics';
import { strings } from '../../../../../../../locales/i18n';
import Routes from '../../../../../../constants/navigation/Routes';
import useHandleSuccessfulOrder from '../../hooks/useHandleSuccessfulOrder';
import Logger from '../../../../../../util/Logger';
import BottomSheet, {
  BottomSheetRef,
} from '../../../../../../component-library/components/BottomSheets/BottomSheet';
import BottomSheetHeader from '../../../../../../component-library/components/BottomSheets/BottomSheetHeader';
import ButtonIcon, {
  ButtonIconSizes,
} from '../../../../../../component-library/components/Buttons/ButtonIcon';
import {
  IconColor,
  IconName,
} from '../../../../../../component-library/components/Icons/Icon';
import { useStyles } from '../../../../../../component-library/hooks';
import styleSheet from './Checkout.styles';
import { useTheme } from '../../../../../../util/theme';
import { AppThemeKey } from '../../../../../../util/theme/models';
import { getProviderWebviewColors } from '../../../utils/getProviderWebviewColors';
import { needsLegacyApplePay } from '../../../utils/needsLegacyApplePay';
import Device from '../../../../../../util/device';
import { shouldStartLoadWithRequest } from '../../../../../../util/browser';
import { CHECKOUT_TEST_IDS } from './Checkout.testIds';
import CapsuleGlass from '../../../../../../component-library/components-temp/CapsuleGlass';

interface CheckoutParams {
  url: string;
  customOrderId?: string;
  provider: Provider;
}

export const createCheckoutNavDetails = createNavigationDetails<CheckoutParams>(
  Routes.RAMP.CHECKOUT,
);

const CheckoutWebView = () => {
  const { selectedAsset, selectedAddress, sdkError, callbackBaseUrl, isBuy } =
    useRampSDK();
  const sheetRef = useRef<BottomSheetRef>(null);
  const dispatch = useDispatch();
  const trackEvent = useAnalytics();
  const [error, setError] = useState('');
  const [customIdData, setCustomIdData] = useState<CustomIdData>();
  const [isRedirectionHandled, setIsRedirectionHandled] = useState(false);
  const [key, setKey] = useState(0);
  const navigation = useNavigation<AppNavigationProp>();
  const params = useParams<CheckoutParams>();
  const handleSuccessfulOrder = useHandleSuccessfulOrder();

  const { url: uri, customOrderId, provider } = params;

  // Resolve the provider's iframe background color for the current theme.
  // Applied to both the component-library BottomSheet (via providerBgStyle) and
  // the WebView (via styles.webview) so the native chrome matches the embedded
  // checkout seamlessly. Unknown providers fall back to the BottomSheet default surface.
  const { themeAppearance } = useTheme();
  const isDark = themeAppearance === AppThemeKey.dark;
  const providerBg = getProviderWebviewColors(provider?.id, isDark);
  const { styles } = useStyles(styleSheet, { providerBg });
  const providerBgStyle = { backgroundColor: providerBg };

  const handleCancelPress = useCallback(() => {
    const chainId = selectedAsset?.network?.chainId || '';
    if (isBuy) {
      trackEvent('ONRAMP_CANCELED', {
        location: 'Provider Webview',
        chain_id_destination: chainId,
        provider_onramp: provider.name,
      });
    } else {
      trackEvent('OFFRAMP_CANCELED', {
        location: 'Provider Webview',
        chain_id_source: chainId,
        provider_offramp: provider.name,
      });
    }
  }, [isBuy, provider.name, selectedAsset?.network?.chainId, trackEvent]);

  const handleClosePress = useCallback(() => {
    handleCancelPress();
    sheetRef.current?.onCloseBottomSheet();
  }, [handleCancelPress]);

  useEffect(() => {
    if (
      !customOrderId ||
      !selectedAsset?.network?.chainId ||
      !selectedAddress
    ) {
      return;
    }
    const customOrderIdData = createCustomOrderIdData(
      customOrderId,
      selectedAsset.network.chainId,
      selectedAddress,
      isBuy ? OrderOrderTypeEnum.Buy : OrderOrderTypeEnum.Sell,
    );
    setCustomIdData(customOrderIdData);
    dispatch(addFiatCustomIdData(customOrderIdData));
  }, [customOrderId, dispatch, isBuy, selectedAsset, selectedAddress]);

  const handleNavigationStateChange = async (navState: WebViewNavigation) => {
    if (
      !isRedirectionHandled &&
      navState.url.startsWith(callbackBaseUrl) &&
      navState.loading === false
    ) {
      setIsRedirectionHandled(true);
      try {
        const parsedUrl = parseUrl(navState.url);
        if (Object.keys(parsedUrl.query).length === 0) {
          // There was no query params in the URL to parse
          // Most likely the user clicked the X in Wyre widget
          // @ts-expect-error navigation prop mismatch
          navigation.getParent()?.pop();
          return;
        }
        if (!selectedAddress) {
          Logger.error(new Error('No address available for selected asset'));
          setError(
            strings(
              'fiat_on_ramp_aggregator.webview_error_no_address_provided',
            ),
          );
          return;
        }
        const orders = await SDK.orders();
        const getOrderFromCallbackMethod = isBuy
          ? 'getOrderFromCallback'
          : 'getSellOrderFromCallback';
        const order = await orders[getOrderFromCallbackMethod](
          provider.id,
          navState?.url,
          selectedAddress,
        );

        if (!order) {
          const noOrderError = new Error(
            `Order could not be retrieved. Callback was ${navState?.url}`,
          );
          Logger.error(noOrderError);
          throw noOrderError;
        }

        if (customIdData) {
          dispatch(removeFiatCustomIdData(customIdData));
        }

        const transformedOrder = {
          ...aggregatorOrderToFiatOrder(order),
          account: selectedAddress,
        };

        handleSuccessfulOrder(transformedOrder);
      } catch (navStateError) {
        setError((navStateError as Error)?.message);
      }
    }
  };

  const handleShouldStartLoadWithRequest = useCallback(
    ({ url }: { url: string }) => shouldStartLoadWithRequest(url, Logger),
    [],
  );

  if (sdkError) {
    return (
      <BottomSheet
        ref={sheetRef}
        shouldNavigateBack
        isFullscreen
        keyboardAvoidingViewEnabled={false}
      >
        <BottomSheetHeader
          endAccessory={
            <CapsuleGlass className="size-10 justify-center">
              <ButtonIcon
                iconName={IconName.Close}
                size={ButtonIconSizes.Lg}
                iconColor={IconColor.Default}
                testID={CHECKOUT_TEST_IDS.CLOSE_BUTTON}
                onPress={handleClosePress}
              />
            </CapsuleGlass>
          }
          style={styles.headerWithoutPadding}
        />
        <ScreenLayout>
          <ScreenLayout.Body>
            <ErrorViewWithReporting
              error={sdkError}
              location={'Provider Webview'}
            />
          </ScreenLayout.Body>
        </ScreenLayout>
      </BottomSheet>
    );
  }

  if (error) {
    return (
      <BottomSheet
        ref={sheetRef}
        shouldNavigateBack
        isFullscreen
        keyboardAvoidingViewEnabled={false}
      >
        <BottomSheetHeader
          endAccessory={
            <CapsuleGlass className="size-10 justify-center">
              <ButtonIcon
                iconName={IconName.Close}
                size={ButtonIconSizes.Lg}
                iconColor={IconColor.Default}
                testID={CHECKOUT_TEST_IDS.CLOSE_BUTTON}
                onPress={handleClosePress}
              />
            </CapsuleGlass>
          }
          style={styles.headerWithoutPadding}
        />

        <ScreenLayout>
          <ScreenLayout.Body>
            <ErrorView
              description={error}
              ctaOnPress={() => {
                setKey((prevKey) => prevKey + 1);
                setError('');
                setIsRedirectionHandled(false);
              }}
              location={'Provider Webview'}
            />
          </ScreenLayout.Body>
        </ScreenLayout>
      </BottomSheet>
    );
  }

  if (uri) {
    return (
      <BottomSheet
        ref={sheetRef}
        shouldNavigateBack
        isFullscreen
        isInteractable={!Device.isAndroid()}
        keyboardAvoidingViewEnabled={false}
        style={providerBgStyle}
      >
        <BottomSheetHeader
          endAccessory={
            <CapsuleGlass className="size-10 justify-center">
              <ButtonIcon
                iconName={IconName.Close}
                size={ButtonIconSizes.Lg}
                iconColor={IconColor.Default}
                testID={CHECKOUT_TEST_IDS.CLOSE_BUTTON}
                onPress={handleClosePress}
              />
            </CapsuleGlass>
          }
          style={styles.headerWithoutPadding}
        />
        <WebView
          key={key}
          style={styles.webview}
          source={{ uri }}
          onHttpError={(syntheticEvent) => {
            const { nativeEvent } = syntheticEvent;
            if (
              nativeEvent.url === uri ||
              nativeEvent.url.startsWith(callbackBaseUrl)
            ) {
              const webviewHttpError = strings(
                'fiat_on_ramp_aggregator.webview_received_error',
                { code: nativeEvent.statusCode },
              );
              setError(webviewHttpError);
            }
          }}
          allowsInlineMediaPlayback
          enableApplePay={needsLegacyApplePay()}
          paymentRequestEnabled
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={[
            'https://*',
            'http://*', // NOSONAR - RN WebView default; omitting it sends HTTP redirects to the system browser
            'about:blank',
            'about:srcdoc',
          ]}
          onNavigationStateChange={handleNavigationStateChange}
          onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
          userAgent={provider?.features?.buy?.userAgent ?? undefined}
          testID={CHECKOUT_TEST_IDS.WEBVIEW}
        />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      ref={sheetRef}
      shouldNavigateBack
      isFullscreen
      keyboardAvoidingViewEnabled={false}
    >
      <BottomSheetHeader
        endAccessory={
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              iconName={IconName.Close}
              size={ButtonIconSizes.Lg}
              iconColor={IconColor.Default}
              testID={CHECKOUT_TEST_IDS.CLOSE_BUTTON}
              onPress={handleClosePress}
            />
          </CapsuleGlass>
        }
        style={styles.headerWithoutPadding}
      />
      <ScreenLayout>
        <ScreenLayout.Body>
          <ErrorView
            description={strings(
              'fiat_on_ramp_aggregator.webview_no_url_provided',
            )}
            location={'Provider Webview'}
          />
        </ScreenLayout.Body>
      </ScreenLayout>
    </BottomSheet>
  );
};

export default CheckoutWebView;
