import React, { useCallback } from 'react';
import { TabView, type SceneRendererProps } from 'react-native-tab-view';
import { strings } from '../../../../locales/i18n';
import TabViewBar, {
  TAB_VIEW_INITIAL_LAYOUT,
  type TabViewRoute,
} from '#app/component-library/components-temp/Tabs/TabViewBar/TabViewBar';
import ErrorBoundary from '#app/components/Views/ErrorBoundary';
import { PopularView } from './PopularView';
import { PackListingsView } from './PackListingsView';
import { CollectionView } from './CollectionView';
import { MarketplaceView } from './MarketplaceView';
import { collectiblesTabs, type CollectiblesTab } from '../routeNames';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { resetTradeScrollOffset } from '#app/components/Nav/Main/HomeTabs/tradeScrollOffset';

interface Props {
  tab?: CollectiblesTab;
  onTabChange: (tab: CollectiblesTab) => void;
}

const routes: TabViewRoute[] = collectiblesTabs.map((tab) => ({
  key: tab,
  title: strings(`collectibles.tabs.${tab}`),
}));

interface SceneProps {
  isActive: boolean;
  jumpTo: (tab: CollectiblesTab) => void;
}

const scenes: Record<
  CollectiblesTab,
  (props: SceneProps) => React.JSX.Element
> = {
  popular: PopularView,
  packs: PackListingsView,
  collection: CollectionView,
  marketplace: MarketplaceView,
};

function renderScene({
  route,
  jumpTo,
  isActive,
}: SceneRendererProps & { route: TabViewRoute; isActive: boolean }) {
  const Scene = scenes[route.key as CollectiblesTab];

  return (
    <ErrorBoundary view={`Collectibles-${route.key}`}>
      <Scene jumpTo={jumpTo} isActive={isActive} />
    </ErrorBoundary>
  );
}

function renderTabBar(
  props: SceneRendererProps & {
    navigationState: { index: number; routes: TabViewRoute[] };
  },
) {
  return <TabViewBar {...props} testID={collectiblesTestIds.tabBar} />;
}

export function HomeView({
  tab,
  onTabChange,
}: Readonly<Props>): React.JSX.Element {
  const index = Math.max(collectiblesTabs.indexOf(tab ?? 'popular'), 0);

  // Switching inner tabs always reveals the pill nav at the top of the new tab.
  const handleIndexChange = useCallback(
    (nextIndex: number) => {
      resetTradeScrollOffset();
      onTabChange(collectiblesTabs[nextIndex]);
    },
    [onTabChange],
  );

  return (
    <TabView
      navigationState={{ index, routes }}
      onIndexChange={handleIndexChange}
      renderScene={(props) =>
        renderScene({
          ...props,
          isActive: props.route.key === routes[index].key,
        })
      }
      renderTabBar={renderTabBar}
      initialLayout={TAB_VIEW_INITIAL_LAYOUT}
      lazy
    />
  );
}
