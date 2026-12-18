import React from 'react';
import { Share } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createUIQueryClient } from '@metamask/react-data-query';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { backgroundState } from '#app/util/test/initial-root-state';
import { strings } from '../../../../locales/i18n';
import ClipboardManager from '#app/core/ClipboardManager';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { renderShortAddress } from '#app/util/address';
import {
  hourMs,
  minuteMs,
} from '#app/features/Collectibles/Collectibles.constants';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import { CardDetailsScreen } from '#app/features/Collectibles/routes/CardDetails';

const mockGoBack = jest.fn();
const mockGetCard = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: { cardId: 'card-1' } }),
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => null,
}));

jest.mock('#app/components/UI/primitives/Image', () => ({
  Image: jest.requireActual('react-native').View,
}));

const ownerAddress = 'Owner111111111111111111111111111111111111111';

let mockWalletItems: { cardId: string }[] = [];

jest.mock(
  '#app/features/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount',
  () => ({
    usePackPartnerAccount: () => ({ id: 'acc-1', address: ownerAddress }),
  }),
);

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useWalletCards',
  () => ({
    useWalletCards: () => ({
      data: { items: mockWalletItems },
    }),
  }),
);

const { formatCurrency } = getFormatters();

const tokenId = 'CbyTyVeJ9NAQ9yEmYsHwcndaeyyWmi2Gq5QsgToAGh2u';

function buildCard(overrides: Partial<ApiCard> = {}): ApiCard {
  return {
    ...mockRevealedCard,
    cardId: 'card-1',
    external_id: tokenId,
    gradingId: '9991115392',
    nftStandard: 'pnft',
    memoId: 'cc-memo',
    owner: ownerAddress,
    buyback: {
      status: 'available',
      amount: '31450000',
      expiresAt: Date.now() + 5 * hourMs + minuteMs,
    },
    ...overrides,
  };
}

function render(card?: ApiCard) {
  const queryClient = createUIQueryClient(
    ['CollectiblesApiDataService'],
    {
      call: (...args) => mockGetCard(...args),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    },
    { defaultOptions: { queries: { gcTime: Infinity, retry: false } } },
  );

  if (card) {
    queryClient.setQueryData(
      [
        'CollectiblesApiDataService:getCard',
        collectiblesApiScope,
        { cardId: card.cardId, includeOffer: true },
      ],
      card,
    );
  }

  return renderWithProvider(
    <QueryClientProvider client={queryClient}>
      <CardDetailsScreen />
    </QueryClientProvider>,
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              ...backgroundState.KeyringController,
              isUnlocked: true,
            },
          },
        },
      },
    },
  );
}

describe('CardDetailsScreen', () => {
  beforeEach(() => {
    mockWalletItems = [];
    mockGetCard.mockReset().mockResolvedValue(buildCard());
    mockGoBack.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the card details, grading and token sections', () => {
    render(buildCard());

    expect(
      screen.getByText(strings('collectibles.card_details.details')),
    ).toBeOnTheScreen();
    expect(screen.getByText(mockRevealedCard.set)).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.card_details.grading')),
    ).toBeOnTheScreen();
    expect(screen.getByText('9991115392')).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.card_details.token_details')),
    ).toBeOnTheScreen();
    expect(screen.getByText(renderShortAddress(tokenId))).toBeOnTheScreen();
    expect(screen.getByText('pnft')).toBeOnTheScreen();
  });

  it('shows "-" for missing values', () => {
    render(buildCard({ gradingId: null, nftStandard: null }));

    expect(
      screen.getAllByText(strings('collectibles.collection.no_value')),
    ).toHaveLength(2);
  });

  it('shows the buyback offer and the time left while the window is open', () => {
    render(buildCard());

    expect(
      screen.getByText(
        strings('collectibles.revealed_card.confirm_buyback', {
          amount: formatCurrency(31.45, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.card_details.hours_left', { count: 5 }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows the minutes left under one hour', () => {
    render(
      buildCard({
        buyback: {
          status: 'available',
          amount: '31450000',
          expiresAt: Date.now() + 30 * minuteMs + 30_000,
        },
      }),
    );

    expect(
      screen.getByText(
        strings('collectibles.card_details.minutes_left', { count: 30 }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows Replay reveal in options once the buyback window has closed on a pulled card', () => {
    render(
      buildCard({
        buyback: {
          status: 'available',
          amount: '31450000',
          expiresAt: Date.now() - minuteMs,
        },
      }),
    );

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.card_details.more_actions')),
    );

    expect(
      screen.getByText(strings('collectibles.card_details.replay_reveal')),
    ).toBeOnTheScreen();
  });

  it('shows Transfer in options when the buyback is unavailable on a card not pulled', () => {
    render(buildCard({ memoId: null, buyback: { status: 'unavailable' } }));

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.card_details.more_actions')),
    );

    expect(
      screen.getByText(strings('collectibles.card_details.transfer')),
    ).toBeOnTheScreen();
  });

  it('lists the options with replay while the window is open', () => {
    render(buildCard());

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.card_details.more_actions')),
    );

    expect(
      screen.getByText(strings('collectibles.card_details.options')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.card_details.transfer_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.card_details.redeem_description')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.card_details.marketplace_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.card_details.replay_reveal_description'),
      ),
    ).toBeOnTheScreen();
  });

  it('copies the token ID', async () => {
    const setString = jest
      .spyOn(ClipboardManager, 'setString')
      .mockResolvedValue(undefined);
    render(buildCard());

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.card_details.copy_token_id')),
    );

    await waitFor(() => expect(setString).toHaveBeenCalledWith(tokenId));
    expect(
      screen.getByLabelText(strings('collectibles.card_details.copied')),
    ).toBeOnTheScreen();
  });

  it('shares the card from the header', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    render(buildCard());

    fireEvent.press(screen.getByLabelText(strings('browser.share')));

    await waitFor(() => expect(shareSpy).toHaveBeenCalled());
    expect(shareSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({ message: mockRevealedCard.name }),
    );
  });

  it('goes back from the header', () => {
    render(buildCard());

    fireEvent.press(screen.getByLabelText(strings('navigation.back')));

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('says the card is safe when it fails to load', async () => {
    mockGetCard.mockReset().mockRejectedValue(new Error('offline'));
    render();

    expect(
      await screen.findByText(strings('collectibles.revealed_card.load_error')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.card_safe')),
    ).toBeOnTheScreen();
  });

  it('treats a card in the wallet as owned even when owner is missing', () => {
    mockWalletItems = [{ cardId: 'card-1' }];
    render(buildCard({ owner: undefined }));

    expect(
      screen.getByText(
        strings('collectibles.revealed_card.confirm_buyback', {
          amount: formatCurrency(31.45, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows Open pack when the card has no owner', () => {
    render(buildCard({ owner: undefined, sourcePackType: 'pokemon-50' }));

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.card_details.open_pack'),
      }),
    ).toBeOnTheScreen();
  });

  it('shows the owner address in card details for another owners card', () => {
    const otherOwner = 'Other222222222222222222222222222222222222222';
    render(buildCard({ owner: otherOwner, sourcePackType: 'pokemon-50' }));

    expect(screen.getByText(renderShortAddress(otherOwner))).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.card_details.open_pack'),
      }),
    ).toBeOnTheScreen();
  });
});
