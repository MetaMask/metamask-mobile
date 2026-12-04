import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { toast } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { storeArcUsageNoticeShown } from '../../../../actions/legalNotices';
import { selectShouldShowArcUsageNotice } from '../../../../selectors/legalNotices';

const ARC_CAIP_CHAIN_ID = 'eip155:5042';
const ARC_NETWORK_NAME = 'arc';

export const useArcUsageNoticeToast = (): void => {
  const dispatch = useDispatch();
  const isFocused = useIsFocused();
  const shouldShow = useSelector(selectShouldShowArcUsageNotice);
  const { trackEvent, createEventBuilder } = useAnalytics();

  useEffect(() => {
    if (!isFocused || !shouldShow) {
      return;
    }
    dispatch(storeArcUsageNoticeShown());
    trackEvent(
      createEventBuilder(MetaMetricsEvents.NETWORK_USAGE_NOTICE_TOAST_VIEWED)
        .addProperties({
          network_name: ARC_NETWORK_NAME,
          chain_id_caip: ARC_CAIP_CHAIN_ID,
        })
        .build(),
    );
    toast({
      title: strings('arc_usage_notice.title'),
      description: strings('arc_usage_notice.description'),
      hasNoTimeout: true,
      // The Toaster dismisses the toast before calling `onClose`.
      onClose: () => {
        trackEvent(
          createEventBuilder(
            MetaMetricsEvents.NETWORK_USAGE_NOTICE_TOAST_INTERACTED,
          )
            .addProperties({
              network_name: ARC_NETWORK_NAME,
              interaction_type: 'dismissed',
              chain_id_caip: ARC_CAIP_CHAIN_ID,
            })
            .build(),
        );
      },
    });
  }, [createEventBuilder, dispatch, isFocused, shouldShow, trackEvent]);
};
