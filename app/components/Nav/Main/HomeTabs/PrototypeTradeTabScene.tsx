import React, { useCallback, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import {
  NavigationRouteContext,
  useFocusEffect,
  useRoute,
} from '@react-navigation/native';

import TradeWalletActions from '../../../Views/TradeWalletActions';
import {
  markTradeMenuClosed,
  openTradeMenu,
  setTradeTabFocused,
  useTradeMenu,
  useTradeTabSnapshot,
} from './tradeTabSnapshot';

const styles = StyleSheet.create({ container: { flex: 1 } });

/**
 * TMCU-1969 prototype: the Trade tab's scene. The page the user left is drawn
 * from a cached snapshot so the menu and its wash sit over it.
 */
const PrototypeTradeTabScene = () => {
  const route = useRoute();
  const snapshotUri = useTradeTabSnapshot();
  const { openedAt, returnTo, dismissRequestedAt } = useTradeMenu();

  useFocusEffect(
    useCallback(() => {
      setTradeTabFocused(true);
      openTradeMenu();
      return () => setTradeTabFocused(false);
    }, []),
  );

  const menuRoute = useMemo(
    () => ({
      ...route,
      params: {
        embeddedInTab: true,
        hasBottomNotch: false,
        anchorsToTabBar: true,
        opensFromCenterTab: true,
        returnTo,
        dismissRequestedAt,
        onMenuClosed: markTradeMenuClosed,
      },
    }),
    [dismissRequestedAt, returnTo, route],
  );

  return (
    <View style={styles.container}>
      {snapshotUri ? (
        <Image
          source={{ uri: snapshotUri }}
          fadeDuration={0}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {openedAt ? (
        <NavigationRouteContext.Provider value={menuRoute}>
          <TradeWalletActions key={openedAt} />
        </NavigationRouteContext.Provider>
      ) : null}
    </View>
  );
};

export default PrototypeTradeTabScene;
