import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useOpenLink } from '#app/platform/links';
import { strings } from '../../../../../locales/i18n';

/**
 * Open a KYC constant or legal catalog URL above the current onboarding step.
 * The WebView fallback is for these destinations only, never user input.
 */
export function useOpenKycLink(): (url: string) => Promise<void> {
  const { openLink } = useOpenLink();

  return useCallback(
    async (url: string) => {
      const result = await openLink(url, {
        mode: 'sheet',
        fallback: 'webview',
        logContext: 'kyc',
      });

      if (
        result.status === 'failed' ||
        (result.status === 'rejected' && result.reason !== 'in-flight')
      ) {
        Alert.alert(
          strings('kyc.kalshi_onboarding.error_title'),
          strings('kyc.kalshi_onboarding.error_body'),
        );
      }
    },
    [openLink],
  );
}
