import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import SitesList from './SitesList';
import { PullToRefresh } from '../../../../../component-library/components-temp/PullToRefresh';
import { useNavigation } from '@react-navigation/native';
import type { SiteData } from '../SiteRowItem/SiteRowItem';
import Routes from '../../../../../constants/navigation/Routes';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => false,
}));

// Records the props FlashList receives so the pull-to-refresh wiring can be
// asserted without rendering a virtualized list.
const mockFlashListProps: { current: Record<string, unknown> } = {
  current: {},
};

// Mock FlashList to render items in tests
jest.mock('@shopify/flash-list', () => {
  const { View } = jest.requireActual('react-native');
  return {
    FlashList: (props: {
      data: SiteData[];
      renderItem: ({ item }: { item: SiteData }) => React.ReactElement;
      keyExtractor: (item: SiteData) => string;
      testID: string;
      refreshControl?: React.ReactElement;
      renderScrollComponent?: unknown;
      // eslint-disable-next-line @typescript-eslint/naming-convention
      ListFooterComponent?: React.ReactElement | null;
      showsVerticalScrollIndicator?: boolean;
    }): React.ReactElement => {
      mockFlashListProps.current = props;
      const {
        data,
        renderItem,
        keyExtractor,
        testID,
        refreshControl,
        ListFooterComponent,
      } = props;

      return (
        <View testID={testID}>
          {data.map((item: SiteData) => {
            const key = keyExtractor(item);
            return (
              <View key={key} testID={`site-list-item-${key}`}>
                {renderItem({ item })}
              </View>
            );
          })}
          {refreshControl}
          {ListFooterComponent}
        </View>
      );
    },
  };
});

// Mock dependencies
jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('../SiteRowItem/SiteRowItem', () => {
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      site,
      onPress,
    }: {
      site: SiteData;
      onPress?: () => void;
      onRemoveFavorite?: () => void;
    }): React.ReactElement => (
      <TouchableOpacity testID={`site-wrapper-${site.id}`} onPress={onPress}>
        <Text testID={`site-id-${site.id}`}>{site.id}</Text>
        <Text testID={`site-name-${site.id}`}>{site.name}</Text>
        <Text testID={`has-onpress-${site.id}`}>{String(!!onPress)}</Text>
      </TouchableOpacity>
    ),
  };
});

describe('SitesList', () => {
  const mockNavigation = {
    navigate: jest.fn(),
  };

  const createSite = (
    id: string,
    overrides: Partial<SiteData> = {},
  ): SiteData => ({
    id,
    name: `Site ${id}`,
    url: `https://site${id}.com`,
    displayUrl: `site${id}.com`,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockFlashListProps.current = {};
    (useNavigation as jest.Mock).mockReturnValue(mockNavigation);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('rendering', () => {
    it('renders with empty sites array', () => {
      const { getByTestId, queryByTestId } = render(<SitesList sites={[]} />);

      expect(getByTestId('sites-list')).toBeOnTheScreen();
      expect(queryByTestId('site-wrapper-1')).toBeNull();
    });

    it('renders with single site', () => {
      const sites = [createSite('1')];

      const { getByTestId, queryByTestId } = render(
        <SitesList sites={sites} />,
      );

      expect(getByTestId('site-wrapper-1')).toBeOnTheScreen();
      expect(queryByTestId('site-wrapper-2')).toBeNull();
    });

    it('renders multiple sites', () => {
      const sites = [
        createSite('1'),
        createSite('2'),
        createSite('3'),
        createSite('4'),
        createSite('5'),
      ];

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('site-wrapper-1')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-2')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-3')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-4')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-5')).toBeOnTheScreen();
    });
  });

  describe('props passthrough', () => {
    it('passes onPress handler to SiteRowItem', () => {
      const sites = [createSite('1')];

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('has-onpress-1').props.children).toBe('true');
    });
  });

  describe('pull to refresh', () => {
    it('wires onRefresh into the pull-to-refresh primitive', () => {
      const onRefresh = jest.fn();

      const { UNSAFE_getByType: unsafeGetByType } = render(
        <SitesList
          sites={[createSite('1')]}
          refreshing={false}
          onRefresh={onRefresh}
        />,
      );

      expect(mockFlashListProps.current.renderScrollComponent).toEqual(
        expect.any(Function),
      );
      expect(mockFlashListProps.current.refreshControl).toBeTruthy();

      act(() => {
        unsafeGetByType(PullToRefresh).props.onRefresh();
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it('renders the plain list when onRefresh is omitted', () => {
      render(<SitesList sites={[createSite('1')]} />);

      expect(mockFlashListProps.current.refreshControl).toBeUndefined();
      expect(mockFlashListProps.current.renderScrollComponent).toBeUndefined();
    });
  });

  describe('navigation', () => {
    it('navigates to browser with site URL when row is pressed', () => {
      const sites = [createSite('1', { url: 'https://example.com' })];

      const { getByTestId } = render(<SitesList sites={sites} />);

      fireEvent.press(getByTestId('site-wrapper-1'));

      expect(mockNavigation.navigate).toHaveBeenCalledWith(
        Routes.BROWSER.HOME,
        expect.objectContaining({
          newTabUrl: 'https://example.com',
          fromTrending: true,
        }),
      );
    });
  });

  describe('site data rendering', () => {
    it('renders sites with correct data', () => {
      const sites = [
        createSite('1', { name: 'MetaMask' }),
        createSite('unique-id-2', { name: 'Uniswap' }),
        createSite('3', { name: 'OpenSea' }),
      ];

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('site-name-1').props.children).toBe('MetaMask');
      expect(getByTestId('site-name-unique-id-2').props.children).toBe(
        'Uniswap',
      );
      expect(getByTestId('site-id-unique-id-2').props.children).toBe(
        'unique-id-2',
      );
    });
  });

  describe('edge cases', () => {
    it('renders with sites containing special characters in IDs', () => {
      const sites = [
        createSite('site-with-dash'),
        createSite('site_with_underscore'),
        createSite('site.with.dot'),
      ];

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('site-wrapper-site-with-dash')).toBeOnTheScreen();
      expect(
        getByTestId('site-wrapper-site_with_underscore'),
      ).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-site.with.dot')).toBeOnTheScreen();
    });

    it('renders with large number of sites', () => {
      const sites = Array.from({ length: 50 }, (_, i) => createSite(`${i}`));

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('site-wrapper-0')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-25')).toBeOnTheScreen();
      expect(getByTestId('site-wrapper-49')).toBeOnTheScreen();
    });

    it('still wires onPress when navigation hook returns undefined', () => {
      (useNavigation as jest.Mock).mockReturnValue(undefined);
      const sites = [createSite('1')];

      const { getByTestId } = render(<SitesList sites={sites} />);

      expect(getByTestId('has-onpress-1').props.children).toBe('true');
    });
  });
});
