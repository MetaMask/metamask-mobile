import React from 'react';
import { Alert } from 'react-native';
import {
  act,
  fireEvent,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import { QueryClientProvider } from '@tanstack/react-query';
import { createUIQueryClient } from '@metamask/react-data-query';
import { SolScope } from '@metamask/keyring-api';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { getFormatters } from '../../../hooks/useFormatters';
import { collectorCryptUrl } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useRevealedCard } from '../hooks/useRevealedCard';
import { mockRevealedCard } from '../mocks/revealedCard';
import type { RevealedCardParams } from '../routeNames';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '../services/clients/collectiblesApiScope';
import { RevealedCard } from './RevealedCard';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockGetRevealedCard = jest.fn();
let mockParams: RevealedCardParams | undefined;
let mockNetworkTier: 'NONE' | 'SLOW_CELLULAR' | null;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
  useRoute: () => ({ params: mockParams }),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('../../primitives/Image', () => ({
  Image: jest.requireActual('react-native').View,
}));

const { formatCurrency } = getFormatters();

function render(component: React.ReactElement) {
  const queryClient = createUIQueryClient(
    ['CollectiblesApiDataService'],
    {
      call: (...args) => mockGetRevealedCard(...args),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    },
    { defaultOptions: { queries: { gcTime: Infinity } } },
  );

  return renderWithProvider(
    <QueryClientProvider client={queryClient}>{component}</QueryClientProvider>,
  );
}

describe('RevealedCard', () => {
  beforeEach(() => {
    mockParams = { mockPurchase: true };
    mockNetworkTier = null;
    mockGetRevealedCard.mockReset();
    mockGoBack.mockClear();
    mockNavigate.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns a disabled query without cached fixture data for a mock purchase', () => {
    const queryClient = createUIQueryClient(
      ['CollectiblesApiDataService'],
      {
        call: (...args) => mockGetRevealedCard(...args),
        subscribe: jest.fn(),
        unsubscribe: jest.fn(),
      },
      { defaultOptions: { queries: { gcTime: Infinity } } },
    );

    const { result } = renderHook(
      () => useRevealedCard({ mockPurchase: true }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      },
    );

    expect(result.current.data).toBeUndefined();
    expect(result.current.status).toBe('pending');
    expect(result.current.isEnabled).toBe(false);
    expect(mockGetRevealedCard).not.toHaveBeenCalled();
  });

  it('keeps bobbing and twisting the loaded slab after the first cycle', () => {
    jest.useFakeTimers();

    try {
      render(<RevealedCard />);
      const slab = screen.getByTestId(collectiblesTestIds.slab);
      const restingTransform = getAnimatedStyle(slab).transform;

      fireEvent(
        screen.getByTestId(collectiblesTestIds.slabImage, {
          includeHiddenElements: true,
        }),
        'load',
      );
      act(() => jest.advanceTimersByTime(1200));

      expect(getAnimatedStyle(slab).transform).not.toEqual(restingTransform);

      act(() => jest.advanceTimersByTime(4000));

      expect(getAnimatedStyle(slab).transform).not.toEqual(restingTransform);
    } finally {
      jest.useRealTimers();
    }
  });

  it('opens the asset on Collector Crypt in SimpleWebview from the header share button', async () => {
    const mint = '8rW2TQ8csCCmkpgi5LDx9LDaZPhTXeHPZ5JhsAjT7o2p';
    const cardId = `pack_partner:${SolScope.Mainnet}:${mint}`;
    mockParams = { cardId };
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId,
    });
    render(<RevealedCard />);

    const shareButton = await screen.findByLabelText(strings('browser.share'));
    fireEvent.press(shareButton);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: `${collectorCryptUrl}assets/solana/${mint}`,
        title: strings('collectibles.carousel.provider'),
      },
    });
  });

  it('hides the header share button when the card has no Collector Crypt asset id', () => {
    render(<RevealedCard />);

    expect(screen.queryByLabelText(strings('browser.share'))).toBeNull();
  });

  it('shows mock card details and the USD offer offline without a live read', () => {
    mockNetworkTier = 'NONE';

    render(<RevealedCard />);

    expect(
      screen.getByTestId(collectiblesTestIds.slabSkeleton, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText(mockRevealedCard.name)).toBeOnTheScreen();
    expect(
      screen.getByText(`${mockRevealedCard.year} ${mockRevealedCard.set}`),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        `PSA 10 · ${strings('collectibles.revealed_card.rarity.rare')}`,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(formatCurrency(37, 'USD'))).toBeOnTheScreen();
    expect(
      screen.getByText(`Confirm buyback · ${formatCurrency(31.45, 'USD')}`),
    ).toBeOnTheScreen();
    expect(mockGetRevealedCard).not.toHaveBeenCalled();
  });

  it('uses the thumbnail for the revealed card on slow cellular', async () => {
    mockParams = { cardId: 'live-card' };
    mockNetworkTier = 'SLOW_CELLULAR';
    const thumbnailUrl = 'https://example.com/card-thumbnail.jpg';
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      thumbnailUrl,
    });

    render(<RevealedCard />);

    const image = await screen.findByTestId(collectiblesTestIds.slabImage, {
      includeHiddenElements: true,
    });
    expect(image.props.source).toEqual({ uri: thumbnailUrl });
  });

  it('keeps the slab skeleton and the Keep action usable after an image failure', () => {
    render(<RevealedCard />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.slabImage, {
        includeHiddenElements: true,
      }),
      'error',
    );
    fireEvent.press(screen.getByTestId(collectiblesTestIds.keepCard));

    expect(
      screen.getByTestId(collectiblesTestIds.slabSkeleton, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('flips the slab after a deliberate swipe and can flip back in the other direction', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    render(<RevealedCard />);
    const slab = () => screen.getByTestId(collectiblesTestIds.slab);
    const swipe = async (translationX: number) =>
      act(async () =>
        fireGestureHandler(getByGestureTestId(collectiblesTestIds.slabPan), [
          { translationX },
        ]),
      );
    fireEvent(
      screen.getByTestId(collectiblesTestIds.slabImage, {
        includeHiddenElements: true,
      }),
      'load',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.slabBackSkeleton, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.slabBackImage, {
        includeHiddenElements: true,
      }),
    ).toBeNull();
    await swipe(-20);
    expect(slab().props.accessibilityHint).toBe(
      strings('collectibles.revealed_card.show_back'),
    );

    await swipe(-140);

    expect(slab().props.accessibilityHint).toBe(
      strings('collectibles.revealed_card.show_front'),
    );
    const back = screen.getByTestId(collectiblesTestIds.slabBackImage, {
      includeHiddenElements: true,
    });
    expect(back.props.source).toEqual({ uri: mockRevealedCard.backImageUrl });

    await swipe(140);

    expect(slab().props.accessibilityHint).toBe(
      strings('collectibles.revealed_card.show_back'),
    );
    expect(alert).not.toHaveBeenCalled();
  });

  it('offers an accessibility action to flip without swiping', () => {
    render(<RevealedCard />);
    fireEvent(
      screen.getByTestId(collectiblesTestIds.slabImage, {
        includeHiddenElements: true,
      }),
      'load',
    );

    fireEvent(
      screen.getByTestId(collectiblesTestIds.slab),
      'accessibilityAction',
      {
        nativeEvent: { actionName: 'activate' },
      },
    );

    expect(
      screen.getByTestId(collectiblesTestIds.slab).props.accessibilityHint,
    ).toBe(strings('collectibles.revealed_card.show_front'));
  });

  it('opens the placeholder only after a completed right swipe', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    render(<RevealedCard />);
    const slider = screen.getByTestId(collectiblesTestIds.buybackSlider);
    fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 300 } } });
    const sliderGesture = screen
      .UNSAFE_getAllByType(GestureDetector)
      .find(({ props }) => props.children.props.testID === slider.props.testID);
    const pan = sliderGesture?.props.gesture;
    expect(pan).toBeDefined();

    fireEvent.press(slider);
    await act(async () => fireGestureHandler(pan, [{ translationX: -230 }]));
    await act(async () => fireGestureHandler(pan, [{ translationX: 75 }]));

    expect(alert).not.toHaveBeenCalled();

    await act(async () => fireGestureHandler(pan, [{ translationX: 230 }]));

    expect(alert).toHaveBeenCalledWith(
      strings('collectibles.revealed_card.buyback_placeholder_title'),
      strings('collectibles.revealed_card.buyback_placeholder_message'),
    );
  });

  it('opens the buyback placeholder through the accessibility action', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    render(<RevealedCard />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );

    expect(alert).toHaveBeenCalledWith(
      strings('collectibles.revealed_card.buyback_placeholder_title'),
      strings('collectibles.revealed_card.buyback_placeholder_message'),
    );
  });

  it('shows the detail skeleton while requesting the pulled card', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockReturnValue(new Promise(() => undefined));

    render(<RevealedCard />);

    expect(
      screen.getByTestId(collectiblesTestIds.revealedCardSkeleton),
    ).toBeOnTheScreen();
    await waitFor(() =>
      expect(mockGetRevealedCard).toHaveBeenCalledWith(
        'CollectiblesApiDataService:getCard',
        collectiblesApiScope,
        'live-card',
        true,
      ),
    );
  });

  it('keeps the card exit available offline without requesting card details', () => {
    mockParams = { cardId: 'live-card' };
    mockNetworkTier = 'NONE';

    render(<RevealedCard />);

    expect(mockGetRevealedCard).not.toHaveBeenCalled();
    expect(screen.getByTestId(collectiblesTestIds.keepCard)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeDisabled();
  });

  it('disables retry without a card ID', () => {
    mockParams = undefined;

    render(<RevealedCard />);

    expect(mockGetRevealedCard).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeDisabled();
  });

  it('offers retry without displaying a response for a different card ID', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockResolvedValue(mockRevealedCard);

    render(<RevealedCard />);

    await screen.findByTestId(collectiblesTestIds.revealedCardError);
    expect(screen.queryByText(mockRevealedCard.name)).toBeNull();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeEnabled();
  });

  it('lets the user retry a failed load', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({
        ...mockRevealedCard,
        cardId: 'live-card',
        year: null,
        insuredValue: null,
      });
    render(<RevealedCard />);

    await screen.findByTestId(collectiblesTestIds.revealedCardError);
    expect(screen.getByTestId(collectiblesTestIds.keepCard)).toBeOnTheScreen();

    fireEvent.press(
      screen.getByText(strings('collectibles.revealed_card.retry')),
    );

    expect(await screen.findAllByText('-')).toHaveLength(2);
    expect(mockGetRevealedCard).toHaveBeenNthCalledWith(
      2,
      'CollectiblesApiDataService:getCard',
      collectiblesApiScope,
      'live-card',
      true,
    );
  });

  it('hides an expired offer and keeps the card available to keep', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      buyback: { ...mockRevealedCard.buyback, expiresAt: Date.now() - 1 },
    });
    render(<RevealedCard />);

    await screen.findByText(
      strings('collectibles.revealed_card.buyback_unavailable'),
    );

    expect(screen.queryByTestId(collectiblesTestIds.buybackSlider)).toBeNull();
    expect(screen.getByTestId(collectiblesTestIds.keepCard)).toBeOnTheScreen();
  });
});
