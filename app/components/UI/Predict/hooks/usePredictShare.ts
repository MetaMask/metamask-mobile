import { useCallback } from 'react';
import { Share } from 'react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import Engine from '../../../../core/Engine';
import { PredictShareStatus } from '../constants/eventNames';
import { strings } from '../../../../../locales/i18n';

interface UsePredictShareParams {
  marketId?: string;
  marketSlug?: string;
}

const usePredictShare = ({ marketId, marketSlug }: UsePredictShareParams) => {
  const handleSharePress = useCallback(async () => {
    Engine.context.PredictController.trackShareAction({
      status: PredictShareStatus.INITIATED,
      marketId,
      marketSlug,
    });

    try {
      const url = `https://link.metamask.com/predict?market=${marketId ?? ''}&utm_source=user_shared`;

      const result = await Share.share(
        {
          url,
          message: `Check out this prediction market on MetaMask:\n\n${url}`,
        },
        {},
      );
      if (result.action === Share.sharedAction) {
        Engine.context.PredictController.trackShareAction({
          status: PredictShareStatus.SUCCESS,
          marketId,
          marketSlug,
        });

        if (
          result.activityType === 'com.apple.UIKit.activity.CopyToPasteboard'
        ) {
          toast({
            title: strings('predict.toasts.copied_to_clipboard'),
            severity: ToastSeverity.Success,
            hasNoTimeout: false,
            showCloseButton: false,
          });
          return;
        }
      } else {
        throw new Error('Failed to share');
      }
    } catch (_error) {
      Engine.context.PredictController.trackShareAction({
        status: PredictShareStatus.FAILED,
        marketId,
        marketSlug,
      });
    }
  }, [marketId, marketSlug]);

  return { handleSharePress };
};

export default usePredictShare;
