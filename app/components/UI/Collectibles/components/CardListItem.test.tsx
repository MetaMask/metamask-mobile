import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { CollectiblesCard } from '#app/components/UI/Collectibles/types/collectibles';
import { createCard } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { CardListItem } from '#app/components/UI/Collectibles/components/CardListItem';

const card: CollectiblesCard = createCard({
  cardId: 'card-1',
  name: 'Lorem ipsum',
  imageUrl: 'https://example.com/card.png',
  grade: 'GEM-MT 10',
  gradingCompany: 'PSA',
  insuredValue: '420000000',
  rarity: 'rare',
  year: '2023',
  set: 'Dolor Sit',
});

describe('CardListItem', () => {
  it('shows the card name', () => {
    render(<CardListItem card={card} />);

    expect(screen.getByText('Lorem ipsum')).toBeOnTheScreen();
  });

  it('shows the year and set', () => {
    render(<CardListItem card={card} />);

    expect(screen.getByText('2023 Dolor Sit')).toBeOnTheScreen();
  });

  it('shows the value with the grade', () => {
    render(<CardListItem card={card} />);

    expect(screen.getByText('$420 · PSA GEM-MT 10')).toBeOnTheScreen();
  });

  it('shows a dash when the value is missing', () => {
    render(
      <CardListItem
        card={{
          ...card,
          insuredValue: null,
          grade: null,
          gradingCompany: null,
        }}
      />,
    );

    expect(
      screen.getByText(strings('collectibles.pack_detail.no_value')),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when there is no image', () => {
    render(<CardListItem card={{ ...card, imageUrl: null }} />);

    expect(
      screen.getByTestId(
        collectiblesTestIds.cardListItemArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(<CardListItem card={card} />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.cardListItemArt(card.cardId)),
      'error',
    );

    expect(
      screen.getByTestId(
        collectiblesTestIds.cardListItemArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });

  it('calls onPress with the card', () => {
    const onPress = jest.fn();
    render(<CardListItem card={card} onPress={onPress} />);

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.cardListItem(card.cardId)),
    );

    expect(onPress).toHaveBeenCalledWith(card);
  });

  it('is not a button without onPress', () => {
    render(<CardListItem card={card} />);

    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });

  it('describes the whole card to screen readers', () => {
    render(<CardListItem card={card} />);

    expect(
      screen.getByLabelText(
        'Lorem ipsum, 2023 Dolor Sit, Rare, $420, PSA GEM-MT 10',
      ),
    ).toBeOnTheScreen();
  });
});
