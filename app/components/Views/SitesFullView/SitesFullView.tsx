import React, { useCallback, useState, useMemo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useAppThemeFromContext } from '../../../util/theme';
import { Theme } from '../../../util/theme/models';
import { useSitesData } from '../../UI/Sites/hooks/useSiteData/useSitesData';
import { useBrowserFavoritesSites } from '../../UI/Sites/hooks/useBrowserFavoritesSites/useBrowserFavoritesSites';
import SitesList from '../../UI/Sites/components/SitesList/SitesList';
import SiteSkeleton from '../../UI/Sites/components/SiteSkeleton/SiteSkeleton';
import SitesSearchFooter from '../../UI/Sites/components/SitesSearchFooter/SitesSearchFooter';
import { removeBookmark } from '../../../actions/bookmarks';
import {
  bookmarkUrlForRemoval,
  type SiteData,
} from '../../UI/Sites/components/SiteRowItem/SiteRowItem';
import {
  HeaderSearch,
  HeaderSearchVariant,
  IconName as DSIconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectExploreBrandRefreshEnabled } from '../../../selectors/featureFlagController/exploreBrandRefresh';

type SitesFullViewParams = { mode?: 'favorites' } | undefined;

const createStyles = (
  theme: Theme,
): {
  safeArea: ViewStyle;
  headerContainer: ViewStyle;
  listContainer: ViewStyle;
} =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background.default,
    },
    headerContainer: {
      backgroundColor: theme.colors.background.default,
    },
    listContainer: {
      flex: 1,
      paddingLeft: 16,
      paddingRight: 16,
      marginTop: 8,
    },
  });

const SitesFullView: React.FC = () => {
  const isGlassHeader = useSelector(selectExploreBrandRefreshEnabled) === true;
  const theme = useAppThemeFromContext();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<{ params: SitesFullViewParams }, 'params'>>();
  const isFavorites = route.params?.mode === 'favorites';

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Always call both hooks unconditionally (Rules of Hooks).
  // useSitesData has a module-level cache so the API is only called once.
  const {
    sites: popularSites,
    isLoading: popularLoading,
    refetch: popularRefetch,
  } = useSitesData(isFavorites ? '' : searchQuery);
  const {
    data: favoriteSites,
    isLoading: favoritesLoading,
    refetch: favoritesRefetch,
  } = useBrowserFavoritesSites(isFavorites ? searchQuery : '');

  const sites = isFavorites ? favoriteSites : popularSites;
  const isLoading = isFavorites ? favoritesLoading : popularLoading;
  const refetchSites = isFavorites ? favoritesRefetch : popularRefetch;
  const title = isFavorites
    ? strings('autocomplete.favorites')
    : strings('trending.popular_sites');

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSearchToggle = useCallback(() => {
    setIsSearchActive((prev) => {
      if (prev) setSearchQuery('');
      return !prev;
    });
  }, []);

  const handleSearchClear = useCallback(() => {
    setSearchQuery('');
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetchSites?.();
    } catch (error) {
      console.warn('Failed to refresh sites:', error);
    } finally {
      setRefreshing(false);
    }
  }, [refetchSites]);

  const renderSkeleton = (): React.ReactElement => (
    <>
      {[...Array(15)].map((_, index) => (
        <SiteSkeleton key={`skeleton-${index}`} />
      ))}
    </>
  );

  const renderFooter = useMemo(() => {
    if (!isSearchActive) return null;
    return <SitesSearchFooter searchQuery={searchQuery} />;
  }, [isSearchActive, searchQuery]);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={
        Platform.OS === 'ios' ? ['left', 'right'] : ['left', 'right', 'bottom']
      }
    >
      <View
        style={[
          styles.headerContainer,
          {
            paddingTop: insets.top,
          },
        ]}
      >
        {isSearchActive ? (
          <HeaderSearch
            variant={HeaderSearchVariant.Inline}
            textFieldSearchProps={{
              value: searchQuery,
              onChangeText: setSearchQuery,
              placeholder: strings('trending.search_sites'),
              inputAccessibilityLabel: strings('trending.search_sites'),
              onPressClearButton: handleSearchClear,
              autoFocus: true,
              testID: 'sites-full-view-header-search-bar',
              clearButtonProps: {
                testID: 'sites-full-view-header-search-field-clear',
              },
            }}
            onPressCancelButton={handleSearchToggle}
            cancelButtonProps={{
              testID: 'sites-full-view-header-search-close',
              className: 'self-center',
              textProps: {
                className: 'text-default',
              },
            }}
            className="mb-0 mr-0"
          />
        ) : (
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            title={title}
            onBack={handleBackPress}
            backButtonProps={{
              testID: 'sites-full-view-header-back-button',
            }}
            endButtonIconProps={[
              {
                iconName: DSIconName.Search,
                onPress: handleSearchToggle,
                testID: 'sites-full-view-header-search-toggle',
              },
            ]}
            testID="sites-full-view-header"
          />
        )}
      </View>

      {/* Keep SitesList (and PullToRefresh) mounted while refreshing so the
          Fox indicator plays its full refreshing and outro animations instead
          of unmounting for the skeleton loader. */}
      {isLoading && !refreshing ? (
        <View style={styles.listContainer}>{renderSkeleton()}</View>
      ) : (
        <View style={styles.listContainer}>
          <SitesList
            key={searchQuery ? 'filtered' : 'all'}
            sites={sites}
            onRemoveFavorite={
              isFavorites
                ? (site: SiteData) =>
                    dispatch(
                      removeBookmark({
                        url: bookmarkUrlForRemoval(site),
                        name: site.name,
                      }),
                    )
                : undefined
            }
            refreshing={refreshing}
            onRefresh={handleRefresh}
            ListFooterComponent={renderFooter}
          />
        </View>
      )}
    </SafeAreaView>
  );
};

SitesFullView.displayName = 'SitesFullView';

export default SitesFullView;
