import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { SvgUri } from 'react-native-svg';
import { strings } from '../../../../../locales/i18n';
import { PackCategoryFilter } from '#app/features/Collectibles/components/filters/PackCategoryFilter';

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

    const chips = within(
      screen.getByLabelText(strings('collectibles.packs.categories')),
    ).getAllByRole('button');

    expect(
      chips.map((chip) => chip.props.accessibilityState?.selected),
    ).toEqual([true, false, false]);
    expect(
      chips.map((chip) => within(chip).getByText(/./).props.children),
    ).toEqual([strings('collectibles.packs.all'), 'Pokémon', 'Sports']);
  });

  it('marks "All" as selected when no category is selected', () => {
    render(<PackCategoryFilter categories={categories} onSelect={jest.fn()} />);

    expect(
      screen.getByRole('button', { name: strings('collectibles.packs.all') }),
    ).toBeSelected();
    expect(screen.getByRole('button', { name: 'Pokémon' })).not.toBeSelected();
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
