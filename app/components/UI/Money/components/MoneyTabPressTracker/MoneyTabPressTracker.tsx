import { useEffect } from 'react';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_TYPES,
} from '../../constants/moneyEvents';
import { LABEL_BY_TAB_BAR_ICON_KEY } from '../../../../../component-library/components/Navigation/TabBar/TabBar.constants';
import { TabBarIconKey } from '../../../../../component-library/components/Navigation/TabBar/TabBar.types';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { useSelector } from 'react-redux';
import { selectMoneyEntryContext } from '../../selectors/entry';
import NavigationService from '../../../../../core/NavigationService/NavigationService';
import Routes from '../../../../../constants/navigation/Routes';
import { getMoneyEntryDecision } from '../../navigation/moneyEntryDecision';
import { startMoneyHomeNavigationTrace } from '../../navigation/moneyHomeNavigationTrace';

/**
 * Renders nothing — exists purely to host the Money analytics hook chain so it
 * is only mounted when the Money account feature flag is enabled. It publishes
 * `trackButtonClicked` to the provided ref so the Money tab's press callback
 * (defined in HomeTabs) can fire the event without HomeTabs itself depending on
 * `useMoneyAnalytics` for every user.
 */

interface MoneyTabPressTrackerProps {
  onRegister: (fn: (() => void) | null) => void;
}

const MoneyTabPressTracker = ({ onRegister }: MoneyTabPressTrackerProps) => {
  const { trackButtonClicked } = useMoneyAnalytics({
    component_name: COMPONENT_NAMES.MONEY_HOME_TAB,
  });

  const entryContext = useSelector(selectMoneyEntryContext);

  useEffect(() => {
    onRegister(() => {
      const decision = getMoneyEntryDecision('home', entryContext);
      const { redirect_target: redirectTarget, button_intent: buttonIntent } =
        decision;

      // A re-tap on the active screen has no layout or focus change to close
      // the span.
      if (
        decision.destination === 'home' &&
        NavigationService.navigation.getCurrentRoute()?.name !==
          Routes.MONEY.HOME
      ) {
        startMoneyHomeNavigationTrace('tab');
      }

      const labelKey = LABEL_BY_TAB_BAR_ICON_KEY[TabBarIconKey.Money];
      trackButtonClicked({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: buttonIntent,
        label_key: labelKey,
        redirect_target: redirectTarget,
      });
    });
    return () => {
      onRegister(null);
    };
  }, [trackButtonClicked, onRegister, entryContext]);

  return null;
};

export default MoneyTabPressTracker;
