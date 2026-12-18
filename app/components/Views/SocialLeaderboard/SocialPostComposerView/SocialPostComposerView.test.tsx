import { QueryClient } from '@tanstack/react-query';
import {
  Icon,
  IconSize,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import React from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  StyleSheet,
  TextInput,
} from 'react-native';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { StackActions } from '@react-navigation/native';
import type { Position } from '@metamask/social-controllers';
import Routes from '../../../../constants/navigation/Routes';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import SocialPostComposerView from './SocialPostComposerView';
import { SocialPostComposerViewSelectorsIDs } from './SocialPostComposerView.testIds';
import { AddPositionBottomSheetSelectorsIDs } from './AddPositionBottomSheet.testIds';
import { getPendingPostsSnapshot as readPins } from '../pendingPosts/pendingPostsStore';
import { isComposerCommentValid } from './commentValidation';
import { KLIPY_STATIC_GIF_EXAMPLE } from '../../../UI/SocialFeed/utils/klipyGifComment';
import type { HardwareTier } from '../../../../util/deviceCapability';
import type { NetworkTier } from '../../../../hooks/useNetworkTier';

jest.mock('../../../hooks/useScreenTransitionComplete', () => ({
  __esModule: true,
  default: () => true,
}));

const mockDsToast = jest.fn();
const mockDsToastDismiss = jest.fn();
jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign((options: unknown) => mockDsToast(options), {
    dismiss: () => mockDsToastDismiss(),
  }),
}));

const mockTrackComposerInteraction = jest.fn();
jest.mock('../analytics', () => ({
  ...jest.requireActual('../analytics'),
  useSocialInteraction: () => jest.fn(),
  useSocialScreenAnalytics: () => mockTrackComposerInteraction,
}));

const mockHeaderRender = jest.fn();
jest.mock(
  '../../../../component-library/components-temp/HeaderBaseGlass',
  () => {
    const Actual = jest.requireActual(
      '../../../../component-library/components-temp/HeaderBaseGlass',
    ).default;
    return {
      __esModule: true,
      default: (props: Record<string, unknown>) => {
        mockHeaderRender();
        return <Actual {...props} />;
      },
    };
  },
);

const mockPositionCardBody = jest.fn<null, [unknown]>();

jest.mock('../../../UI/SocialFeed/components/SocialFeedPositionCard', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="composer-position-preview" />,
    PositionCardBody: (props: unknown) => {
      mockPositionCardBody(props);
      return <View testID="composer-position-preview" />;
    },
  };
});

jest.mock('../../../UI/SocialFeed/live/SocialLivePricesProvider', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => (
      <View testID="composer-live-prices">{children}</View>
    ),
  };
});

let mockHardwareTier: HardwareTier | null = 'HIGH';
let mockNetworkTier: NetworkTier | null = 'WIFI';

jest.mock('../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../util/deviceCapability'),
  getHardwareTier: () => mockHardwareTier,
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  ...jest.requireActual('../../../../hooks/useNetworkTier'),
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('../../../UI/SocialFeed/utils/perp', () => ({
  isPerpPosition: (position: { chain?: string }) =>
    position.chain === 'hyperliquid',
  isClosedPosition: () => false,
  getPerpPositionDirection: () => null,
  getSupportedXyzPerpMarketSymbol: (symbol: string) => ({
    targetSymbol: symbol === 'NVDA' ? 'xyz:NVDA' : symbol,
  }),
}));

jest.mock('../../../UI/SocialFeed/utils/formatters', () => ({
  formatPercent: () => '+0.02%',
  formatSignedUsd: () => '+$1',
  formatSignedAbbreviatedUsd: () => '+$1',
  formatTradeUnitPrice: () => '$1,842',
  formatUsd: () => '$720.00',
  formatFeedTimestamp: () => 'Now',
}));

let mockIsProfileTradingActivityPrivate = false;
jest.mock('../../../../selectors/profileController', () => ({
  ...jest.requireActual('../../../../selectors/profileController'),
  selectIsProfileTradingActivityPrivate: () =>
    mockIsProfileTradingActivityPrivate,
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
let mockRouteParams: unknown;
const OPENED_FROM_OWN_PROFILE = {
  index: 1,
  routes: [
    { name: Routes.SOCIAL.V1_PROFILE },
    { name: Routes.SOCIAL.POST_COMPOSER },
  ],
};
let mockNavigationState: unknown;
const mockRefetch = jest.fn().mockResolvedValue(undefined);
const mockCreateSwapComment = jest.fn();
let mockClient: QueryClient;
const getPendingPostsSnapshot = () => readPins(mockClient);
const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
const mockUseMyProfile = jest.fn();
const linkedProfile = {
  profileId: 'current-user',
  displayName: 'Giga Whale',
  handle: 'giga-whale',
  linkedAccountAddress: '0x1111111111111111111111111111111111111111',
};

const openSpot: Position = {
  positionId: 'eth-spot',
  tokenSymbol: 'ETH',
  tokenName: 'Ethereum',
  tokenAddress: '0xeth',
  chain: 'ethereum',
  positionAmount: 0.24,
  boughtUsd: 442,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 442,
  trades: [],
  lastTradeAt: Date.now(),
  currentValueUSD: 720,
  pnlValueUsd: 278,
  pnlPercent: 0.02,
};

const liveSpot: Position = {
  ...openSpot,
  tokenAddress: '0x6b175474e89094c44da98b954eedeac495271d0f',
};

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
      dispatch: mockDispatch,
      getState: () => mockNavigationState,
      isFocused: jest.fn(() => true),
      addListener: jest.fn(() => jest.fn()),
    }),
    useRoute: () => ({ params: mockRouteParams }),
  };
});

jest.mock('../MyProfileView/hooks', () => ({
  useMyProfile: () => mockUseMyProfile(),
}));

const mockUseTraderPositions = jest.fn();

jest.mock('../TraderProfileView/hooks', () => ({
  useTraderPositions: (...args: unknown[]) => mockUseTraderPositions(...args),
}));

jest.mock('../TraderProfileView/components/PositionRow', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      position,
      onPress,
    }: {
      position: Position;
      onPress?: (next: Position) => void;
    }) => (
      <Pressable
        testID={`position-row-${position.tokenSymbol}`}
        onPress={() => onPress?.(position)}
      >
        <Text>{position.tokenSymbol}</Text>
      </Pressable>
    ),
  };
});

jest.mock('../../../UI/SocialFeed/components/PositionTokenAvatar', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('./GifPickerSheet', () => {
  const { Pressable, View } = jest.requireActual('react-native');
  const { KLIPY_STATIC_GIF_EXAMPLE: gifUrl } = jest.requireActual(
    '../../../UI/SocialFeed/utils/klipyGifComment',
  );
  return {
    __esModule: true,
    default: ({ onSelect }: { onSelect: (gifUrl: string) => void }) => (
      <View testID="gif-picker-sheet">
        <Pressable
          testID="gif-picker-select"
          onPress={() => onSelect(gifUrl)}
        />
      </View>
    ),
  };
});

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key}:${JSON.stringify(vars)}` : key,
}));

jest.mock('./createSwapCommentApi', () => ({
  createSwapComment: (...args: unknown[]) => mockCreateSwapComment(...args),
}));

const mockReportSocialServiceFailure = jest.fn();
jest.mock('../../../../util/social/socialServiceTelemetry', () => ({
  ...jest.requireActual('../../../../util/social/socialServiceTelemetry'),
  reportSocialServiceFailure: (...args: unknown[]) =>
    mockReportSocialServiceFailure(...args),
}));

const mockInvalidateModerationStatus = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../UI/SocialFeed/moderationApi', () => ({
  ...jest.requireActual('../../../UI/SocialFeed/moderationApi'),
  invalidateModerationStatus: () => mockInvalidateModerationStatus(),
}));

jest.mock('../../../../core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    get queryClient() {
      return mockClient;
    },
  },
}));

describe('SocialPostComposerView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;
    mockHardwareTier = 'HIGH';
    mockNetworkTier = 'WIFI';
    mockNavigationState = OPENED_FROM_OWN_PROFILE;
    mockUseMyProfile.mockReturnValue({
      profile: linkedProfile,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
    jest.useFakeTimers();
    mockClient = new QueryClient();
    mockClient.invalidateQueries = mockInvalidateQueries;
    mockCreateSwapComment.mockResolvedValue({
      uid: 'comment-1',
      commentText: 'this is alpha',
      timestamp: 1700000000,
      author: { id: 'current-user', name: 'Giga Whale' },
    });
    mockUseTraderPositions.mockReturnValue({
      openPositions: [openSpot],
      closedPositions: [],
      isLoadingOpen: false,
      isLoadingClosed: false,
      error: null,
      openError: null,
      closedError: null,
      refetch: mockRefetch,
    });
  });

  afterEach(() => {
    mockClient.clear();
    jest.useRealTimers();
  });

  const expectToast = (title: string) =>
    expect(mockDsToast).toHaveBeenCalledWith(
      expect.objectContaining({ title, severity: 'danger' }),
    );

  it('enables Post by default', () => {
    renderWithProvider(<SocialPostComposerView />);

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('shows the position toast when Post is tapped without a position', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expectToast('social_leaderboard.composer.toast_add_position');
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('shows the words toast when Post is tapped with a position but no text', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expectToast('social_leaderboard.composer.toast_add_words');
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('prioritizes the position toast when both position and text are missing', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockDsToast).toHaveBeenCalledTimes(1);
    expectToast('social_leaderboard.composer.toast_add_position');
  });

  it('does not show a validation toast when the post is valid', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockDsToast).not.toHaveBeenCalled();
  });

  it('keeps text past 2500 characters and disables Post', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'a'.repeat(2501),
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT).props.value,
    ).toHaveLength(2501);
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.CHARACTER_COUNT),
    ).toHaveTextContent(
      'social_leaderboard.composer.character_count:{"count":2501,"limit":2500}',
    );
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeDisabled();
  });

  it('keeps Post enabled at 2500 characters', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'a'.repeat(2500),
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('counts each emoji as one character and keeps Post enabled at 2500 emoji', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      '😀'.repeat(2500),
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.CHARACTER_COUNT),
    ).toHaveTextContent(
      'social_leaderboard.composer.character_count:{"count":2500,"limit":2500}',
    );
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
    expect(
      screen.queryByTestId(
        SocialPostComposerViewSelectorsIDs.POST_BUTTON_BLOCKED,
        { includeHiddenElements: true },
      ),
    ).not.toBeOnTheScreen();
  });

  it('rejects comments that contain a url', () => {
    expect(isComposerCommentValid('this is https://phish.test')).toBe(false);
  });

  it('enables Post after a valid comment and selected position', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('shows the words toast when the comment is only whitespace', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      '   \n  ',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expectToast('social_leaderboard.composer.toast_add_words');
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  const pressBlockedPost = () =>
    fireEvent.press(
      screen.getByTestId(
        SocialPostComposerViewSelectorsIDs.POST_BUTTON_BLOCKED,
        { includeHiddenElements: true },
      ),
    );

  it('records a blocked submit when Post is pressed with no position', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'submit_blocked',
      { blocked_submit_reason: 'no_position' },
    );
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('records a blocked submit when the caption is empty', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'submit_blocked',
      { blocked_submit_reason: 'empty_caption' },
    );
  });

  it('records a blocked submit when the caption is longer than 2500 characters', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'a'.repeat(2501),
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    pressBlockedPost();

    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'submit_blocked',
      { blocked_submit_reason: 'too_long' },
    );
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('enables the Post button once the comment has text', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'hi',
    );

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('shows the words toast for a GIF-only comment', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expectToast('social_leaderboard.composer.toast_add_words');
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('enables the Post button for written text with a GIF', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'hi',
    );

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('shows the words toast for a non-KLIPY image with no text', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'onImageChange',
      { nativeEvent: { uri: 'https://media.test/party.gif' } },
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expectToast('social_leaderboard.composer.toast_add_words');
    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('does not submit a comment when the text is empty and no GIF is attached', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('replaces the selected position and removes it from the preview', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.REMOVE_POSITION),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.REMOVE_POSITION),
    );

    expect(
      screen.queryByTestId(SocialPostComposerViewSelectorsIDs.REMOVE_POSITION),
    ).toBeNull();
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    ).toBeOnTheScreen();
  });

  it('focuses the comment field once after the screen transition', () => {
    const focusSpy = jest
      .spyOn(TextInput.prototype, 'focus')
      .mockImplementation(() => undefined);

    renderWithProvider(<SocialPostComposerView />);

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT).props
        .autoFocus,
    ).toBeUndefined();
    expect(focusSpy).toHaveBeenCalledTimes(1);

    focusSpy.mockRestore();
  });

  it('dismisses the keyboard when the empty composer area is pressed', () => {
    const dismissSpy = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => undefined);

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(
        SocialPostComposerViewSelectorsIDs.DISMISS_KEYBOARD_SURFACE,
      ),
    );

    expect(dismissSpy).toHaveBeenCalledTimes(1);

    dismissSpy.mockRestore();
  });

  it('keeps the position and gif chips above the keyboard on Android', () => {
    const platformDescriptor = Object.getOwnPropertyDescriptor(Platform, 'OS');
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'android',
    });
    const listeners = new Map<string, ((event?: unknown) => void)[]>();
    const addListenerMock = Keyboard.addListener as jest.Mock;
    const originalAddListener = addListenerMock.getMockImplementation();
    addListenerMock.mockImplementation((eventName, callback) => {
      const callbacks = listeners.get(eventName) ?? [];
      callbacks.push(callback as (event?: unknown) => void);
      listeners.set(eventName, callbacks);
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof Keyboard.addListener
      >;
    });

    try {
      renderWithProvider(<SocialPostComposerView />);

      act(() => {
        listeners.get('keyboardDidShow')?.forEach((callback) => {
          callback({
            endCoordinates: { height: 320 },
          });
        });
      });

      expect(
        StyleSheet.flatten(
          screen.getByTestId(SocialPostComposerViewSelectorsIDs.ACTION_BAR)
            .props.style,
        ).paddingBottom,
      ).toBe(332);
    } finally {
      if (originalAddListener) {
        addListenerMock.mockImplementation(originalAddListener);
      } else {
        addListenerMock.mockRestore();
      }
      if (platformDescriptor) {
        Object.defineProperty(Platform, 'OS', platformDescriptor);
      }
    }
  });

  it('dismisses the keyboard on drag and on taps the scroll content does not handle', () => {
    renderWithProvider(<SocialPostComposerView />);

    const scrollView = screen.getByTestId(
      SocialPostComposerViewSelectorsIDs.SCROLL,
    );

    expect(scrollView.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scrollView.props.keyboardDismissMode).toBe(
      Platform.OS === 'ios' ? 'interactive' : 'on-drag',
    );
    expect(StyleSheet.flatten(scrollView.props.contentContainerStyle)).toEqual(
      expect.objectContaining({ flexGrow: 1 }),
    );
  });

  it('opens the GIF picker from the GIF chip without attaching a gif', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );

    expect(screen.getByTestId('gif-picker-sheet')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(SocialPostComposerViewSelectorsIDs.GIF_PREVIEW),
    ).toBeNull();
  });

  it('includes the selected gif on the submitted post', async () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateSwapComment).toHaveBeenCalledWith({
        commentText: `this is alpha\n${KLIPY_STATIC_GIF_EXAMPLE}`,
        positionUid: 'eth-spot',
        source: 'metamask-mobile',
      });
    });
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith('post_shared', {
      share_destination: 'metamask_post',
      trade_type: 'spot',
    });
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'post_submitted',
      expect.not.objectContaining({ share_destination: expect.anything() }),
    );
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'post_submitted',
      expect.objectContaining({
        asset: 'ETH',
        post_id: 'comment-1',
        author_trader_id: 'current-user',
        has_thesis: true,
        has_attached_position: true,
        is_held_position: true,
      }),
    );

    await waitFor(() => {
      expect(getPendingPostsSnapshot()[0]?.post.gifUri).toBe(
        KLIPY_STATIC_GIF_EXAMPLE,
      );
    });
  });

  it('attaches the GIF chosen from the picker', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_PREVIEW).props
        .source,
    ).toEqual({ uri: KLIPY_STATIC_GIF_EXAMPLE });
    expect(screen.queryByTestId('gif-picker-sheet')).toBeNull();
  });

  it('posts via swap-comments then returns to the social home', async () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateSwapComment).toHaveBeenCalledWith({
        commentText: 'this is alpha',
        positionUid: 'eth-spot',
        source: 'metamask-mobile',
      });
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['social', expect.any(Number), null, 'feed'],
    });
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
      { pop: true },
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    const [entry] = getPendingPostsSnapshot();
    expect(entry).toMatchObject({
      commentId: 'comment-1',
      positionId: 'eth-spot',
      ownerProfileId: 'current-user',
    });
    expect(entry.post).toMatchObject({
      isPending: true,
      authorHandle: 'Giga Whale',
      timestampMs: 1700000000 * 1000,
    });
  });

  it('falls back to the profile display name when the server sends no name', async () => {
    mockCreateSwapComment.mockResolvedValue({
      uid: 'comment-1',
      commentText: 'this is alpha',
      timestamp: 1700000000,
      author: { id: 'current-user', name: '' },
    });
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(getPendingPostsSnapshot()[0]?.post.authorHandle).toBe(
        linkedProfile.displayName,
      );
    });
  });

  // The server returns `feedItem: null` for a position no feed lists.
  it('adds no pending post when no feed will serve the comment', async () => {
    mockCreateSwapComment.mockResolvedValue({
      uid: 'comment-1',
      commentText: 'this is alpha',
      timestamp: 1700000000,
      author: { id: 'current-user', name: 'Giga Whale' },
      positionUid: 'eth-spot',
      feedItem: null,
    });
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
        { pop: true },
      );
    });
    expect(getPendingPostsSnapshot()).toHaveLength(0);
  });

  it('refetches the moderation status when the post is refused with a 403', async () => {
    mockCreateSwapComment.mockRejectedValue(
      Object.assign(new Error('forbidden'), { httpStatus: 403 }),
    );

    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockInvalidateModerationStatus).toHaveBeenCalled();
    });
    expect(mockDsToast).toHaveBeenCalled();
  });

  it('stays on the composer and shows a toast when createSwapComment fails', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    mockCreateSwapComment.mockRejectedValue(new Error('409'));

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockDsToast).toHaveBeenCalled();
    });

    expect(announce).toHaveBeenCalledWith(
      'social_leaderboard.composer.post_failed_announcement',
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(getPendingPostsSnapshot()).toHaveLength(0);
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'post_failed',
      expect.objectContaining({ asset: 'ETH', failure_reason: 'unknown' }),
    );
    expect(mockReportSocialServiceFailure).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        surface: 'post_composer',
        operation: 'create_comment',
        endpoint: 'create_comment',
        profileId: 'current-user',
      }),
    );
  });

  it('shows the post failure toast and reports to Sentry when creating a post takes longer than 7 seconds', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    mockCreateSwapComment.mockImplementation(
      () => new Promise(() => undefined),
    );

    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await act(async () => {
      await jest.advanceTimersByTimeAsync(6999);
    });
    expect(mockDsToast).not.toHaveBeenCalled();
    expect(mockReportSocialServiceFailure).not.toHaveBeenCalled();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });

    expect(mockDsToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Danger,
        title: 'social_leaderboard.composer.post_failed',
      }),
    );
    expect(announce).toHaveBeenCalledWith(
      'social_leaderboard.composer.post_failed_announcement',
    );
    expect(mockReportSocialServiceFailure).toHaveBeenCalledTimes(1);
    expect(mockReportSocialServiceFailure).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        surface: 'post_composer',
        operation: 'create_comment_timeout',
        endpoint: 'create_comment',
      }),
    );
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'post_failed',
      expect.objectContaining({ failure_reason: 'timeout' }),
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(getPendingPostsSnapshot()).toHaveLength(0);
  });

  it('closes the composer from the header close button', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.CLOSE_BUTTON),
    );

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('draws the attachment close ring outside a smaller icon', () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );
    fireEvent.press(screen.getByTestId('position-row-ETH'));
    fireEvent(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'onImageChange',
      { nativeEvent: { uri: 'https://media.test/party.gif' } },
    );

    [
      SocialPostComposerViewSelectorsIDs.REMOVE_POSITION,
      SocialPostComposerViewSelectorsIDs.REMOVE_GIF,
    ].forEach((testID) => {
      const button = screen.getByTestId(testID);
      const disc = StyleSheet.flatten(button.props.style);
      let ringNode = button.parent;
      while (
        ringNode &&
        StyleSheet.flatten(ringNode.props.style)?.borderWidth !== 2
      ) {
        ringNode = ringNode.parent;
      }
      const ring = StyleSheet.flatten(ringNode?.props.style);

      expect(within(button).UNSAFE_getByType(Icon).props.size).toBe(
        IconSize.Md,
      );
      expect(button).toHaveProp('hitSlop', 6);
      expect(disc).toEqual(expect.objectContaining({ width: 32, height: 32 }));
      expect(ring).toEqual(
        expect.objectContaining({
          width: 36,
          height: 36,
          borderWidth: 2,
          top: -14,
          right: -14,
        }),
      );
    });
  });

  it('shows a gif preview when the keyboard inserts an image', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'onImageChange',
      { nativeEvent: { uri: 'https://media.test/party.gif' } },
    );

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_PREVIEW),
    ).toBeOnTheScreen();
  });

  it('shows the position card when opened with an attached position', () => {
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.getByTestId('composer-position-preview')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    ).toBeNull();
  });

  it('renders the expanded card without copy trade in the composer preview', () => {
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({ comment: '' }),
        expanded: true,
        showCopyTrade: false,
      }),
    );
  });

  it('does not re-render the screen chrome while typing', () => {
    renderWithProvider(<SocialPostComposerView />);
    const input = screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT);
    const headerRendersBeforeTyping = mockHeaderRender.mock.calls.length;

    ['a', 'ab', 'abc'].forEach((text) => {
      fireEvent.changeText(input, text);
    });

    expect(mockHeaderRender).toHaveBeenCalledTimes(headerRendersBeforeTyping);
  });

  it('does not rebuild the preview while typing', () => {
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);
    const input = screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT);
    const previewRendersBeforeTyping = mockPositionCardBody.mock.calls.length;

    fireEvent.changeText(input, 'this is alpha');

    // The card never shows the caption, so typing leaves the preview alone.
    expect(mockPositionCardBody).toHaveBeenCalledTimes(
      previewRendersBeforeTyping,
    );
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({ comment: '' }),
      }),
    );
  });

  it('keeps the character count a constant width with equal-width digits', () => {
    renderWithProvider(<SocialPostComposerView />);

    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.CHARACTER_COUNT),
    ).toHaveStyle({ fontVariant: ['tabular-nums'] });
  });

  it('wraps the composer preview in the live price provider', () => {
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(
      within(screen.getByTestId('composer-live-prices')).getByTestId(
        'composer-position-preview',
      ),
    ).toBeOnTheScreen();
  });

  it('passes a live price source to the composer preview for an open position', () => {
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          live: expect.objectContaining({ kind: 'spot' }),
        }),
      }),
    );
  });

  it('keeps the composer preview static on the low hardware tier on a slow network', () => {
    mockHardwareTier = 'LOW';
    mockNetworkTier = 'SLOW_CELLULAR';
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.queryByTestId('composer-live-prices')).toBeNull();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.not.objectContaining({ live: expect.anything() }),
      }),
    );
  });

  it('keeps the composer preview static while offline', () => {
    mockHardwareTier = 'HIGH';
    mockNetworkTier = 'NONE';
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.queryByTestId('composer-live-prices')).toBeNull();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.not.objectContaining({ live: expect.anything() }),
      }),
    );
  });

  it('keeps the composer preview live on the high hardware tier on wifi', () => {
    mockHardwareTier = 'HIGH';
    mockNetworkTier = 'WIFI';
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.getByTestId('composer-live-prices')).toBeOnTheScreen();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          live: expect.objectContaining({ kind: 'spot' }),
        }),
      }),
    );
  });

  it('keeps the composer preview live on the low hardware tier on wifi', () => {
    mockHardwareTier = 'LOW';
    mockNetworkTier = 'WIFI';
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.getByTestId('composer-live-prices')).toBeOnTheScreen();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          live: expect.objectContaining({ kind: 'spot' }),
        }),
      }),
    );
  });

  it('keeps the composer preview live when the hardware tier is unknown on a slow network', () => {
    mockHardwareTier = null;
    mockNetworkTier = 'SLOW_CELLULAR';
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.getByTestId('composer-live-prices')).toBeOnTheScreen();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          live: expect.objectContaining({ kind: 'spot' }),
        }),
      }),
    );
  });

  it('keeps the composer preview live when the network tier is unknown', () => {
    mockHardwareTier = 'HIGH';
    mockNetworkTier = null;
    mockRouteParams = { position: liveSpot, entryPoint: 'token_details' };

    renderWithProvider(<SocialPostComposerView />);

    expect(screen.getByTestId('composer-live-prices')).toBeOnTheScreen();
    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          live: expect.objectContaining({ kind: 'spot' }),
        }),
      }),
    );
  });

  it('marks the composer preview with the attached KLIPY GIF', () => {
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));

    const [props] = mockPositionCardBody.mock.lastCall ?? [];
    expect(props).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          comment: '',
          commentGifUrl: KLIPY_STATIC_GIF_EXAMPLE,
        }),
      }),
    );
  });

  it('does not submit a GIF-only comment', () => {
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    expect(mockCreateSwapComment).not.toHaveBeenCalled();
  });

  it('keeps the caption text free of the GIF URL on the pending post', async () => {
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.GIF_CHIP),
    );
    fireEvent.press(screen.getByTestId('gif-picker-select'));
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(getPendingPostsSnapshot()[0]?.post.item).toMatchObject({
        comment: 'this is alpha',
        commentGifUrl: KLIPY_STATIC_GIF_EXAMPLE,
      });
    });
  });

  const postWithOpenSpot = async () => {
    renderWithProvider(<SocialPostComposerView />);
    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );
    await waitFor(() => {
      expect(getPendingPostsSnapshot()).toHaveLength(1);
    });
  };

  it('pops back to the Social V1 feed on Trending when opened from it', async () => {
    mockNavigationState = {
      index: 1,
      routes: [
        { name: Routes.SOCIAL.V1 },
        { name: Routes.SOCIAL.POST_COMPOSER },
      ],
    };
    mockRouteParams = { position: openSpot, entryPoint: 'perps' };

    await postWithOpenSpot();

    expect(mockDispatch).toHaveBeenCalledWith(
      StackActions.popTo(
        Routes.SOCIAL.V1,
        { initialTab: 'trending' },
        { merge: true },
      ),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('returns to the Social home tab on Trending when opened from it', async () => {
    mockNavigationState = {
      index: 1,
      routes: [
        {
          name: Routes.HOME_TABS,
          state: {
            index: 1,
            routes: [{ name: Routes.WALLET.HOME }, { name: Routes.SOCIAL.TAB }],
          },
        },
        { name: Routes.SOCIAL.POST_COMPOSER },
      ],
    };
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };

    await postWithOpenSpot();

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
      { pop: true },
    );
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('returns to the Social tab on Trending when opened from another home tab', async () => {
    mockNavigationState = {
      index: 1,
      routes: [
        {
          name: Routes.HOME_TABS,
          state: { index: 0, routes: [{ name: Routes.WALLET.HOME }] },
        },
        { name: Routes.SOCIAL.POST_COMPOSER },
      ],
    };
    mockRouteParams = { position: openSpot, entryPoint: 'token_details' };

    await postWithOpenSpot();

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
      { pop: true },
    );
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it.each([
    ['their own trader id', { traderId: 'current-user' }],
    ['another trader', { traderId: 'someone-else' }],
  ])(
    'pops to the Social tab on Trending when opened from a profile with %s',
    async (_label, params) => {
      mockNavigationState = {
        index: 1,
        routes: [
          { name: Routes.SOCIAL.V1_PROFILE, params },
          { name: Routes.SOCIAL.POST_COMPOSER },
        ],
      };
      mockRouteParams = { position: openSpot, entryPoint: 'token_details' };

      await postWithOpenSpot();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
        { pop: true },
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    },
  );

  it('pops to the Social tab on Trending when shared from Perps', async () => {
    mockNavigationState = {
      index: 1,
      routes: [
        { name: 'PerpsSharePositionView' },
        { name: Routes.SOCIAL.POST_COMPOSER },
      ],
    };
    mockRouteParams = { position: openSpot, entryPoint: 'perps' };

    await postWithOpenSpot();

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
      { pop: true },
    );
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('opens the share sheet from the Position chip', () => {
    renderWithProvider(<SocialPostComposerView />);

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    );

    expect(
      screen.getByTestId(AddPositionBottomSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
  });

  it('closes when opened without a linked wallet or tradeInFlight', () => {
    mockUseMyProfile.mockReturnValue({
      profile: { ...linkedProfile, linkedAccountAddress: undefined },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    renderWithProvider(<SocialPostComposerView />);

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('stays open for tradeInFlight when the linked wallet is missing', () => {
    mockUseMyProfile.mockReturnValue({
      profile: { ...linkedProfile, linkedAccountAddress: undefined },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
    mockRouteParams = {
      tradeInFlight: {
        transactionHash: '0xabc',
        chain: 'base',
        tokenAddress: '0xpump',
      },
      preview: {
        tokenSymbol: 'PUMP',
        tokenAddress: '0xpump',
        chain: 'base',
        side: 'buy',
      },
    };

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );

    expect(mockGoBack).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();
  });

  it('posts tradeInFlight without a position picker and pins it to Following and Posts', async () => {
    mockRouteParams = {
      tradeInFlight: {
        transactionHash: '0xabc',
        chain: 'base',
        tokenAddress: '0xpump',
      },
      preview: {
        tokenSymbol: 'PUMP',
        tokenAddress: '0xpump',
        chain: 'base',
        side: 'buy',
        costLabel: '$329.47',
      },
    };

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );

    expect(
      screen.queryByTestId(SocialPostComposerViewSelectorsIDs.POSITION_CHIP),
    ).toBeNull();
    expect(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).toBeEnabled();

    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateSwapComment).toHaveBeenCalledWith({
        commentText: 'this is alpha',
        tradeInFlight: {
          transactionHash: '0xabc',
          chain: 'base',
          tokenAddress: '0xpump',
        },
        source: 'metamask-mobile',
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { initialTab: 'trending' } },
        { pop: true },
      );
    });
    const [entry] = getPendingPostsSnapshot();
    expect(entry).toMatchObject({
      commentId: 'comment-1',
      positionId: null,
      post: expect.objectContaining({
        isPending: true,
        item: expect.objectContaining({ variant: 'spotShare' }),
      }),
    });
    expect(mockDsToast).not.toHaveBeenCalled();
  });

  it('posts a Hyperliquid order id without a transaction hash', async () => {
    mockRouteParams = {
      tradeInFlight: {
        orderId: '42',
        chain: 'hyperliquid',
        tokenAddress: 'ETH',
      },
      preview: {
        product: 'perps',
        tokenSymbol: 'ETH',
        tradeSymbol: 'ETH',
        tokenAddress: 'ETH',
        direction: 'long',
        leverageLabel: '40x',
      },
    };

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'this is alpha',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateSwapComment).toHaveBeenCalledWith({
        commentText: 'this is alpha',
        tradeInFlight: {
          orderId: '42',
          chain: 'hyperliquid',
          tokenAddress: 'ETH',
        },
        source: 'metamask-mobile',
      });
    });
    expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
      'post_submitted',
      expect.objectContaining({
        trade_type: 'perps',
        asset: 'ETH',
      }),
    );
  });

  it('sends the remapped HIP-3 perp symbol as asset when posting a selected perps position', async () => {
    mockRouteParams = {
      position: {
        ...openSpot,
        positionId: 'nvda-perp',
        chain: 'hyperliquid',
        tokenSymbol: 'NVDA',
      },
    };

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'long nvda',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
        'post_submitted',
        expect.objectContaining({
          trade_type: 'perps',
          asset: 'xyz:NVDA',
        }),
      );
    });
  });

  it('sends tradeSymbol as asset when posting a HIP-3 perps trade in flight', async () => {
    mockRouteParams = {
      tradeInFlight: {
        orderId: '99',
        chain: 'hyperliquid',
        tokenAddress: 'xyz:NVDA',
      },
      preview: {
        product: 'perps',
        tokenSymbol: 'NVDA',
        tradeSymbol: 'xyz:NVDA',
        tokenAddress: 'xyz:NVDA',
        direction: 'long',
        leverageLabel: '10x',
      },
    };

    renderWithProvider(<SocialPostComposerView />);

    fireEvent.changeText(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'in flight nvda',
    );
    fireEvent.press(
      screen.getByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() => {
      expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
        'post_submitted',
        expect.objectContaining({
          trade_type: 'perps',
          asset: 'xyz:NVDA',
        }),
      );
    });
  });

  describe('private profile', () => {
    beforeEach(() => {
      mockIsProfileTradingActivityPrivate = true;
    });

    afterEach(() => {
      mockIsProfileTradingActivityPrivate = false;
    });

    it('shows the private state instead of the editor for a private profile', () => {
      renderWithProvider(<SocialPostComposerView />);

      expect(
        screen.getByTestId(SocialPostComposerViewSelectorsIDs.PRIVATE_STATE),
      ).toBeOnTheScreen();
      expect(
        screen.getByText('social_leaderboard.composer.private_description'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      ).toBeNull();
      expect(
        screen.queryByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
      ).toBeNull();
    });

    it('marks the private state title as a heading', () => {
      renderWithProvider(<SocialPostComposerView />);

      expect(
        screen.getByRole('header', {
          name: 'social_leaderboard.trader_profile.private_title_own',
        }),
      ).toBeOnTheScreen();
    });

    it('opens trading activity settings from the privacy settings button', () => {
      renderWithProvider(<SocialPostComposerView />);

      fireEvent.press(
        screen.getByTestId(
          SocialPostComposerViewSelectorsIDs.PRIVACY_SETTINGS_BUTTON,
        ),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.MANAGE_PROFILE_TRADING_ACTIVITY,
      );
      expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
        'button_clicked',
        'success',
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('goes back when the close button is pressed', () => {
      renderWithProvider(<SocialPostComposerView />);

      fireEvent.press(
        screen.getByTestId(SocialPostComposerViewSelectorsIDs.CLOSE_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockTrackComposerInteraction).toHaveBeenCalledWith(
        'button_clicked',
        'dismissed',
      );
    });

    it('shows the private state for a post-trade entry without submitting', () => {
      mockRouteParams = {
        tradeInFlight: {
          orderId: '42',
          chain: 'hyperliquid',
          tokenAddress: 'ETH',
        },
      };

      renderWithProvider(<SocialPostComposerView />);

      expect(
        screen.getByTestId(SocialPostComposerViewSelectorsIDs.PRIVATE_STATE),
      ).toBeOnTheScreen();
      expect(mockCreateSwapComment).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('shows the editor when the composer opens again after the profile goes public', () => {
      const { unmount } = renderWithProvider(<SocialPostComposerView />);

      unmount();
      mockIsProfileTradingActivityPrivate = false;
      renderWithProvider(<SocialPostComposerView />);

      expect(
        screen.queryByTestId(SocialPostComposerViewSelectorsIDs.PRIVATE_STATE),
      ).toBeNull();
      expect(
        screen.getByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      ).toBeOnTheScreen();
    });
  });
});
