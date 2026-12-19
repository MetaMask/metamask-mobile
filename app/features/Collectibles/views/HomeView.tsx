import React from 'react';
import { Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabView, type SceneRendererProps } from 'react-native-tab-view';
import { Icon, IconName, IconSize } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../locales/i18n';
import HeaderGlass, {
  useHeaderGlassInset,
} from '#app/component-library/components-temp/HeaderGlass';
import HeaderStandardGlass from '#app/component-library/components-temp/HeaderStandardGlass';
import CapsuleGlass from '#app/component-library/components-temp/CapsuleGlass';
import TabViewBar, {
  TAB_VIEW_INITIAL_LAYOUT,
  type TabViewRoute,
} from '#app/component-library/components-temp/Tabs/TabViewBar/TabViewBar';
import ErrorBoundary from '#app/components/Views/ErrorBoundary';
import { PopularView } from './PopularView';
import { PackListingsView } from './PackListingsView';
import { CollectionView } from './CollectionView';
import { MarketplaceView } from './MarketplaceView';
import {
  collectiblesTabs,
  type CollectiblesTab,
} from '#app/features/Collectibles/navigation';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';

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
  headerInset: number;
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

export function HomeView({ tab, onTabChange }: Readonly<Props>) {
  const { style } = useTailwind();
  const { goBack } = useNavigation();
  const { top: safeAreaTop } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: onHeaderLayout } = useHeaderGlassInset(
    true,
    safeAreaTop,
  );
  const pagerTopInset = Platform.OS === 'ios' ? safeAreaTop : 0;
  const sceneHeaderInset = Math.max(0, headerInset - pagerTopInset);
  const index = Math.max(collectiblesTabs.indexOf(tab ?? 'popular'), 0);

  function renderScene({
    route,
    jumpTo,
    isActive,
  }: SceneRendererProps & { route: TabViewRoute; isActive: boolean }) {
    const Scene = scenes[route.key as CollectiblesTab];

    return (
      <ErrorBoundary view={`Collectibles-${route.key}`}>
        <Scene
          jumpTo={jumpTo}
          isActive={isActive}
          headerInset={sceneHeaderInset}
        />
      </ErrorBoundary>
    );
  }

  function renderTabBar(
    props: SceneRendererProps & {
      navigationState: { index: number; routes: TabViewRoute[] };
    },
  ) {
    return (
      <HeaderGlass
        backdrop="static"
        backdropExtension={80}
        containerStyle={style('overflow-hidden border-b border-muted')}
        onLayout={onHeaderLayout}
      >
        <HeaderStandardGlass
          isFloating={false}
          includesTopInset
          title={strings('collectibles.title')}
          backButtonProps={{
            testID: collectiblesTestIds.homeBackButton,
            accessibilityLabel: strings('navigation.back'),
          }}
          onBack={goBack}
          endAccessory={
            routes[index].key === 'collection' ? (
              <CapsuleGlass className="size-10 justify-center">
                <Icon
                  name={IconName.Clock}
                  size={IconSize.Lg}
                  accessibilityLabel={strings('collectibles.history')}
                />
              </CapsuleGlass>
            ) : undefined
          }
        />
        <TabViewBar {...props} className="pb-2" />
      </HeaderGlass>
    );
  }

  return (
    <TabView
      navigationState={{ index, routes }}
      onIndexChange={(i) => onTabChange(collectiblesTabs[i])}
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
