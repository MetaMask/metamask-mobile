import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SvgUri } from 'react-native-svg';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { PackCategoryFilter } from '#app/components/UI/Collectibles/components/PackCategoryFilter';

jest.mock('react-native-svg', () => ({
  ...jest.requireActual('react-native-svg'),
  SvgUri: jest.fn(() => null),
}));

const categories = [
  { id: 'pokemon', name: 'Pokémon' },
  { id: 'sports', name: 'Sports' },
];

describe('PackCategoryFilter', () => {
  it('shows "All" first, then the categories', () => {
    render(<PackCategoryFilter categories={categories} onSelect={jest.fn()} />);

    const chipIds = screen
      .getAllByTestId(/^collectibles-packs-chip-/)
      .map((chip) => chip.props.testID);

    expect(chipIds).toEqual(
      ['all', 'pokemon', 'sports'].map(collectiblesTestIds.packsCategoryChip),
    );
  });

  it('marks "All" as selected when no category is selected', () => {
    render(<PackCategoryFilter categories={categories} onSelect={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsCategoryChip('all')),
    ).toBeSelected();
    expect(
      screen.getByTestId(collectiblesTestIds.packsCategoryChip('pokemon')),
    ).not.toBeSelected();
  });

  it('reports the pressed category', () => {
    const onSelect = jest.fn();
    render(
      <PackCategoryFilter
        categories={categories}
        selectedId="pokemon"
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByText('Sports'));

    expect(onSelect).toHaveBeenCalledWith('sports');
  });

  it('renders the category label when the icon URL is missing', () => {
    jest.mocked(SvgUri).mockClear();

    render(
      <PackCategoryFilter
        categories={[{ id: 'pokemon', name: 'Pokémon' }]}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByText('Pokémon')).toBeOnTheScreen();
    expect(SvgUri).not.toHaveBeenCalled();
  });

  it('uses the category icon URL from the API', () => {
    const iconUrl = 'https://example.com/packCategoryIcons/new-category.svg';
    jest.mocked(SvgUri).mockClear();

    render(
      <PackCategoryFilter
        categories={[
          {
            id: 'pokemon',
            name: 'Pokémon',
            iconUrl: 'https://example.com/packCategoryIcons/pokemon.svg',
          },
          { id: 'new-category', name: 'New category', iconUrl },
        ]}
        onSelect={jest.fn()}
      />,
    );

    expect(
      jest.mocked(SvgUri).mock.calls.map(([props]) => props.uri),
    ).toContain(iconUrl);
  });

  it('reports no category when "All" is pressed', () => {
    const onSelect = jest.fn();
    render(
      <PackCategoryFilter
        categories={categories}
        selectedId="pokemon"
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByText(strings('collectibles.packs.all')));

    expect(onSelect).toHaveBeenCalledWith(undefined);
  });
});
