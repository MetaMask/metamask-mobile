import React, { useCallback } from 'react';
import { FlashList } from '@shopify/flash-list';
import { useNavigation } from '@react-navigation/native';
import SiteRowItem, { SiteData } from '../SiteRowItem/SiteRowItem';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { PullToRefresh } from '../../../../../component-library/components-temp/PullToRefresh';

export interface SitesListProps {
  sites: SiteData[];
  refreshing?: boolean;
  onRefresh?: () => void;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ListFooterComponent?: React.ReactElement | null;
  onRemoveFavorite?: (site: SiteData) => void;
}

const SitesList: React.FC<SitesListProps> = ({
  sites,
  refreshing,
  onRefresh,
  ListFooterComponent,
  onRemoveFavorite,
}) => {
  const navigation = useNavigation<AppNavigationProp>();

  const renderSiteItem = useCallback(
    ({ item }: { item: SiteData }) => {
      const handlePress = (): void => {
        navigation.navigate(Routes.BROWSER.HOME, {
          newTabUrl: item.url,
          timestamp: Date.now(),
          fromTrending: true,
        });
      };

      return (
        <SiteRowItem
          site={item}
          onPress={handlePress}
          onRemoveFavorite={
            onRemoveFavorite ? (): void => onRemoveFavorite(item) : undefined
          }
        />
      );
    },
    [navigation, onRemoveFavorite],
  );

  if (!onRefresh) {
    return (
      <FlashList
        testID="sites-list"
        data={sites}
        renderItem={renderSiteItem}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={ListFooterComponent}
      />
    );
  }

  return (
    <PullToRefresh refreshing={refreshing ?? false} onRefresh={onRefresh}>
      {({ scrollProps, refreshControl, renderScrollComponent }) => (
        <FlashList
          testID="sites-list"
          data={sites}
          renderItem={renderSiteItem}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
          renderScrollComponent={renderScrollComponent}
          refreshControl={refreshControl}
          ListFooterComponent={ListFooterComponent}
        />
      )}
    </PullToRefresh>
  );
};

SitesList.displayName = 'SitesList';

export default SitesList;
