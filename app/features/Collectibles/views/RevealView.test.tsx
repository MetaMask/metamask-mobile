import React from 'react';
import { Share } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import { QueryClientProvider } from '@tanstack/react-query';
import { createUIQueryClient } from '@metamask/react-data-query';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { usdcSolana } from '#app/components/UI/PayWith/constants';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';
import { collectiblesRoutes } from '#app/features/Collectibles/navigation';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import { RevealView } from '#app/features/Collectibles/views/RevealView';

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockPopTo = jest.fn();
const mockGetRevealedCard = jest.fn();
const mockPayWithOptions = [{ ...usdcSolana, balance: '932.97' }];
let mockCardId: string | undefined;
let mockNetworkTier: 'NONE' | 'SLOW_CELLULAR' | null;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    dispatch: mockDispatch,
    popTo: mockPopTo,
  }),
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('#app/components/UI/QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: mockPayWithOptions }),
}));

jest.mock('#app/components/UI/primitives/Image', () => ({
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
  queryClient.setQueryData(
    [
      'CollectiblesApiDataService:getCard',
      collectiblesApiScope,
      mockRevealedCard.cardId,
      true,
    ],
    mockRevealedCard,
  );

  return renderWithProvider(
    <QueryClientProvider client={queryClient}>{component}</QueryClientProvider>,
  );
}

describe('RevealView', () => {
  beforeEach(() => {
    mockCardId = mockRevealedCard.cardId;
    mockNetworkTier = null;
    mockGetRevealedCard.mockReset().mockResolvedValue(mockRevealedCard);
    mockGoBack.mockClear();
    mockDispatch.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps bobbing and twisting the loaded slab after the first cycle', () => {
    jest.useFakeTimers();

    try {
      render(<RevealView cardId={mockCardId} />);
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
    render(<RevealView cardId={mockCardId} />);

    fireEvent.press(screen.getByLabelText(strings('browser.share')));

    await waitFor(() => expect(shareSpy).toHaveBeenCalled());
    expect(shareSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({ message: mockRevealedCard.name }),
    );
  });

  it('shows mock card details and the USD offer offline without a live read', () => {
    mockNetworkTier = 'NONE';

    render(<RevealView cardId={mockCardId} />);

    expect(
      screen.getByTestId(collectiblesTestIds.slabSkeleton, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText(mockRevealedCard.name)).toBeOnTheScreen();
    expect(
      screen.getByText(
        `${mockRevealedCard.set} • ${strings('collectibles.revealed_card.rarity.rare')}`,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(formatCurrency(37, 'USD'))).toBeOnTheScreen();
    expect(
      screen.getByText(`Accept buyback · ${formatCurrency(31.45, 'USD')}`),
    ).toBeOnTheScreen();
    expect(mockGetRevealedCard).not.toHaveBeenCalled();
  });

  it('uses the thumbnail for the revealed card on slow cellular', async () => {
    mockCardId = 'live-card';
    mockNetworkTier = 'SLOW_CELLULAR';
    const thumbnailUrl = 'https://example.com/card-thumbnail.jpg';
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      thumbnailUrl,
    });

    render(<RevealView cardId={mockCardId} />);

    const image = await screen.findByTestId(collectiblesTestIds.slabImage, {
      includeHiddenElements: true,
    });
    expect(image.props.source).toEqual({ uri: thumbnailUrl });
  });

  it('keeps the slab skeleton and the Keep action usable after an image failure', () => {
    render(<RevealView cardId={mockCardId} />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.slabImage, {
        includeHiddenElements: true,
      }),
      'error',
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.keep_card'),
      }),
    );

    expect(
      screen.getByTestId(collectiblesTestIds.slabSkeleton, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(mockPopTo).toHaveBeenCalledWith(
      collectiblesRoutes.home,
      { tab: 'collection' },
      { merge: true },
    );
  });

  it('flips the slab after a deliberate swipe and can flip back in the other direction', async () => {
    render(<RevealView cardId={mockCardId} />);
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
    render(<RevealView cardId={mockCardId} />);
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
    render(<RevealView cardId={mockCardId} />);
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
      screen.getByText(
        strings('collectibles.sold_card.received', {
          amount: formatNumber(31.45, {
            signDisplay: 'exceptZero',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        formatNumber(932.97, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      ),
    ).toBeOnTheScreen();
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('shows the sold state through the accessibility action', () => {
    render(<RevealView cardId={mockCardId} />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );

    expect(screen.getByTestId(collectiblesTestIds.soldCard)).toBeOnTheScreen();
    expect(screen.queryByTestId(collectiblesTestIds.revealedCard)).toBeNull();
  });

  it('returns home to open the buy sheet from the sold state', () => {
    render(<RevealView cardId={mockCardId} />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.buybackSlider),
      'accessibilityAction',
      { nativeEvent: { actionName: 'activate' } },
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.sold_card.open_again'),
      }),
    );

    expect(mockPopTo).toHaveBeenCalledWith(
      collectiblesRoutes.home,
      { openBuySheet: mockRevealedCard.sourcePackType },
      { merge: true },
    );
  });

  it('shows the detail skeleton while requesting the pulled card', async () => {
    mockCardId = 'live-card';
    mockGetRevealedCard.mockReturnValue(new Promise(() => undefined));

    render(<RevealView cardId={mockCardId} />);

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
    mockCardId = 'live-card';
    mockNetworkTier = 'NONE';

    render(<RevealView cardId={mockCardId} />);

    expect(mockGetRevealedCard).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.keep_card'),
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeDisabled();
  });

  it('disables retry without a card ID', () => {
    mockCardId = undefined;

    render(<RevealView cardId={mockCardId} />);

    expect(mockGetRevealedCard).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeDisabled();
  });

  it('offers retry without displaying a response for a different card ID', async () => {
    mockCardId = 'live-card';
    mockGetRevealedCard.mockResolvedValue(mockRevealedCard);

    render(<RevealView cardId={mockCardId} />);

    await screen.findByTestId(collectiblesTestIds.revealedCardError);
    expect(screen.queryByText(mockRevealedCard.name)).toBeNull();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeEnabled();
  });

  it('lets the user retry a failed load', async () => {
    mockCardId = 'live-card';
    mockGetRevealedCard
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({
        ...mockRevealedCard,
        cardId: 'live-card',
        year: null,
        insuredValue: null,
      });
    render(<RevealView cardId={mockCardId} />);

    await screen.findByTestId(collectiblesTestIds.revealedCardError);
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.keep_card'),
      }),
    ).toBeOnTheScreen();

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
    mockCardId = 'live-card';
    mockGetRevealedCard.mockResolvedValue({
      ...mockRevealedCard,
      cardId: 'live-card',
      buyback: { ...mockRevealedCard.buyback, expiresAt: Date.now() - 1 },
    });
    render(<RevealView cardId={mockCardId} />);

    await screen.findByText(
      strings('collectibles.revealed_card.buyback_unavailable'),
    );

    expect(screen.queryByTestId(collectiblesTestIds.buybackSlider)).toBeNull();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.keep_card'),
      }),
    ).toBeOnTheScreen();
  });
});
