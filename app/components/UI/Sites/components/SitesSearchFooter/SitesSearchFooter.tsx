import React, { useCallback } from 'react';
import { TouchableOpacity } from 'react-native';
import {
  Box,
  Text,
  TextVariant,
  Icon,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import Routes from '../../../../../constants/navigation/Routes';
import { selectSearchEngine } from '../../../../../reducers/browser/selectors';
import { SEARCH_ENGINE_URLS, SearchEngine } from '../../../../../util/browser';
import AppConstants from '../../../../../core/AppConstants';
import isUrlFn from 'is-url';

// TODO: @MetaMask/design-system-engineers
// Use the concrete Box component props here instead of BoxProps.
// In MetaMask Mobile, extending BoxProps in forwarding wrappers can fail TS checks
// because consumer code may resolve older @types/react-native callback types while
// MMDS Box resolves React Native bundled types. Deriving props from the component
// keeps wrapper props aligned with the actual JSX contract until the library-level
// typing story is unified.
// https://github.com/MetaMask/metamask-design-system/issues/1115
type BoxComponentProps = React.ComponentProps<typeof Box>;

export type SearchFooterAction = 'open_url' | 'engine_search';

export interface SitesSearchFooterProps {
  searchQuery: string;
  /**
   * Callback for when pressing a sites footer link
   * Defaults to browser navigation.
   * @default useSearchFooterBrowserNavigation - default to explore feature browser navigation
   * @param {string} url - Url to navigate
   * @param {SearchFooterAction} action - Which footer link was pressed
   * @returns
   */
  onPress?: (url: string, action: SearchFooterAction) => void;
  containerStyle?: BoxComponentProps['style'];
}

// Note: This regex intentionally does not require a fully valid URL
const URL_REGEX = /^(https?:\/\/)?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+([/?].*)?$/;

/**
 * Checks if a string looks like a URL
 */
function looksLikeUrl(str: string): boolean {
  return isUrlFn(str) || URL_REGEX.test(str);
}

export const useSearchFooterBrowserNavigation = () => {
  const navigation = useNavigation<AppNavigationProp>();

  const onPress = useCallback(
    (url: string) => {
      navigation.navigate(Routes.BROWSER.HOME, {
        newTabUrl: url,
        timestamp: Date.now(),
        fromTrending: true,
      });
    },
    [navigation],
  );

  return { onPress };
};

const SitesSearchFooter: React.FC<SitesSearchFooterProps> = ({
  searchQuery,
  onPress,
  containerStyle,
}) => {
  const tw = useTailwind();
  const searchEngine = useSelector(selectSearchEngine);
  const { onPress: exploreOnPress } = useSearchFooterBrowserNavigation();

  const handlePress = onPress ?? exploreOnPress;

  if (!searchQuery || searchQuery.length === 0) {
    return null;
  }

  const isUrl = looksLikeUrl(searchQuery.toLowerCase());

  const engineKey = searchEngine ?? AppConstants.DEFAULT_SEARCH_ENGINE;
  const resolvedEngine: SearchEngine = SEARCH_ENGINE_URLS[
    engineKey as SearchEngine
  ]
    ? (engineKey as SearchEngine)
    : AppConstants.DEFAULT_SEARCH_ENGINE;
  const searchUrl =
    SEARCH_ENGINE_URLS[resolvedEngine] + encodeURIComponent(searchQuery);

  const searchEngineLabel = resolvedEngine;

  return (
    <Box style={containerStyle}>
      {isUrl && (
        <TouchableOpacity
          style={tw.style('flex-row items-center py-4')}
          onPress={() => handlePress(searchQuery, 'open_url')}
          testID="trending-search-footer-url-link"
        >
          <Box className="flex-1">
            <Text
              variant={TextVariant.BodyMd}
              // eslint-disable-next-line tailwindcss/no-custom-classname
              className="text-primary"
              numberOfLines={1}
            >
              {searchQuery}
            </Text>
          </Box>
          <Box className="ml-3">
            <Icon
              name={IconName.Arrow2UpRight}
              size={IconSize.Md}
              // eslint-disable-next-line tailwindcss/no-custom-classname
              className="text-primary"
            />
          </Box>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={tw.style('flex-row items-center py-4')}
        onPress={() => handlePress(searchUrl, 'engine_search')}
        testID="trending-search-footer-search-link"
      >
        <Box className="flex-1 flex-row items-center">
          <Text
            variant={TextVariant.BodyMd}
            // eslint-disable-next-line tailwindcss/no-custom-classname
            className="text-primary shrink-0"
          >
            Search for {'"'}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            // eslint-disable-next-line tailwindcss/no-custom-classname
            className="text-primary shrink"
            numberOfLines={1}
          >
            {searchQuery}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            // eslint-disable-next-line tailwindcss/no-custom-classname
            className="text-primary shrink-0"
          >
            {'"'} on {searchEngineLabel}
          </Text>
        </Box>
        <Box className="ml-3">
          <Icon
            name={IconName.Arrow2UpRight}
            size={IconSize.Md}
            // eslint-disable-next-line tailwindcss/no-custom-classname
            className="text-primary"
          />
        </Box>
      </TouchableOpacity>
    </Box>
  );
};

SitesSearchFooter.displayName = 'SitesSearchFooter';

export default SitesSearchFooter;
