import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';
import DisneyLorcanaIcon from '../assets/category-icons/disney-lorcana.svg';
import OnePieceIcon from '../assets/category-icons/one-piece.svg';
import PokemonIcon from '../assets/category-icons/pokemon.svg';
import RiftboundIcon from '../assets/category-icons/riftbound.svg';
import SportsIcon from '../assets/category-icons/sports.svg';
import WatchesIcon from '../assets/category-icons/watches.svg';

type CategoryIcon = FC<SvgProps>;

const packCategoryIconById: Record<string, CategoryIcon> = {
  pokemon: PokemonIcon,
  'one-piece': OnePieceIcon,
  sports: SportsIcon,
  watches: WatchesIcon,
  riftbound: RiftboundIcon,
  lorcana: DisneyLorcanaIcon,
  'disney-lorcana': DisneyLorcanaIcon,
};

export function getPackCategoryIcon(categoryId: string) {
  return packCategoryIconById[categoryId];
}
