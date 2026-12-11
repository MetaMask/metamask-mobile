import React from 'react';
import { Share } from 'react-native';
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
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '../../../hooks/useFormatters';
import { usdcSolana } from '#app/components/UI/PayWith/constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useRevealedCard } from '../hooks/useRevealedCard';
import { mockRevealedCard } from '../mocks/revealedCard';
import type { CardParams } from '../routeNames';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '../services/clients/collectiblesApiScope';
import { CollectibleCard } from './CollectibleCard';

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockGetRevealedCard = jest.fn();
const mockPayWithOptions = [{ ...usdcSolana, balance: '932.97' }];
let mockParams: CardParams | undefined;
let mockNetworkTier: 'NONE' | 'SLOW_CELLULAR' | null;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, dispatch: mockDispatch }),
  useRoute: () => ({ params: mockParams }),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('#app/components/UI/QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: mockPayWithOptions }),
}));

const mockUsePackType = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: (packType: string) => mockUsePackType(packType),
  }),
);

jest.mock('../../primitives/Image', () => ({
  Image: jest.requireActual('react-native').View,
}));

const { formatCurrency, formatNumber } = getFormatters();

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

describe('CollectibleCard', () => {
  beforeEach(() => {
    mockParams = { mockPurchase: true };
    mockNetworkTier = null;
    mockGetRevealedCard.mockReset();
    mockGoBack.mockClear();
    mockDispatch.mockClear();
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
      render(<CollectibleCard />);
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

  it('shares the card name from the header share button', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    render(<CollectibleCard />);

    fireEvent.press(screen.getByLabelText(strings('browser.share')));

    await waitFor(() => expect(shareSpy).toHaveBeenCalled());
    expect(shareSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({ message: mockRevealedCard.name }),
    );
  });

  it('shows mock card details and the USD offer offline without a live read', () => {
    mockNetworkTier = 'NONE';

    render(<CollectibleCard />);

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

    render(<CollectibleCard />);

    const image = await screen.findByTestId(collectiblesTestIds.slabImage, {
      includeHiddenElements: true,
    });
    expect(image.props.source).toEqual({ uri: thumbnailUrl });
  });

  it('keeps the slab skeleton and the Keep action usable after an image failure', () => {
    render(<CollectibleCard />);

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
    render(<CollectibleCard />);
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
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('offers an accessibility action to flip without swiping', () => {
    render(<CollectibleCard />);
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

  it('shows the sold state only after a completed right swipe', async () => {
    render(<CollectibleCard />);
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

    expect(screen.queryByTestId(collectiblesTestIds.soldCard)).toBeNull();

    await act(async () => fireGestureHandler(pan, [{ translationX: 230 }]));

    expect(screen.getByTestId(collectiblesTestIds.soldCard)).toBeOnTheScreen();
    expect(screen.getAllByTestId(collectiblesTestIds.soldRibbon)).toHaveLength(
      2,
    );
    expect(
      screen.getAllByTestId(collectiblesTestIds.slabGrayscale, {
        includeHiddenElements: true,
      }),
    ).toHaveLength(2);
    expect(
      screen.getByTestId(collectiblesTestIds.soldCardReceived),
    ).toHaveTextContent(
      strings('collectibles.sold_card.received', {
        amount: formatNumber(31.45, {
          signDisplay: 'exceptZero',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      }),
    );
    expect(
      screen.getByTestId(collectiblesTestIds.soldCardBalance),
    ).toHaveTextContent(
      formatNumber(932.97, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    );
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('shows the sold state through the accessibility action', () => {
    render(<CollectibleCard />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );

    expect(screen.getByTestId(collectiblesTestIds.soldCard)).toBeOnTheScreen();
    expect(screen.queryByTestId(collectiblesTestIds.revealedCard)).toBeNull();
  });

  it('opens the buy sheet for the same pack from the sold state', async () => {
    mockUsePackType.mockReturnValue({ data: undefined, isPending: true });
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      imageUrl: 'https://example.com/slab.png',
      sourcePackType: 'pokemon-elite',
    });
    render(<CollectibleCard />);

    fireEvent(
      await screen.findByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );
    fireEvent.press(screen.getByTestId(collectiblesTestIds.soldCardOpenAgain));

    expect(
      await screen.findByTestId(collectiblesTestIds.buySheetSkeleton),
    ).toBeOnTheScreen();
    expect(mockUsePackType).toHaveBeenCalledWith('pokemon-elite');
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('goes back from the sold state when the pack is unknown', () => {
    render(<CollectibleCard />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );
    fireEvent.press(screen.getByTestId(collectiblesTestIds.soldCardOpenAgain));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('shows the detail skeleton while requesting the pulled card', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockReturnValue(new Promise(() => undefined));

    render(<CollectibleCard />);

    expect(
      screen.getByTestId(collectiblesTestIds.revealedCardSkeleton),
    ).toBeOnTheScreen();
    await waitFor(() =>
      expect(mockGetRevealedCard).toHaveBeenCalledWith(
        'CollectiblesApiDataService:getCard',
        collectiblesApiScope,
        { cardId: 'live-card', includeOffer: true },
      ),
    );
  });

  it('keeps the card exit available offline without requesting card details', () => {
    mockParams = { cardId: 'live-card' };
    mockNetworkTier = 'NONE';

    render(<CollectibleCard />);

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

    render(<CollectibleCard />);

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

    render(<CollectibleCard />);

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
    render(<CollectibleCard />);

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
      { cardId: 'live-card', includeOffer: true },
    );
  });

  it('hides an expired offer and keeps the card available to keep', async () => {
    mockParams = { cardId: 'live-card' };
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      buyback: { ...mockRevealedCard.buyback, expiresAt: Date.now() - 1 },
    });
    render(<CollectibleCard />);

    await screen.findByText(
      strings('collectibles.revealed_card.buyback_unavailable'),
    );

    expect(screen.queryByTestId(collectiblesTestIds.buybackSlider)).toBeNull();
    expect(screen.getByTestId(collectiblesTestIds.keepCard)).toBeOnTheScreen();
  });
});
