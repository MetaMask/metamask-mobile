import { brandColor } from '@metamask/design-tokens';
import BaseballIcon from './assets/category-icons/baseball.svg';
import BasketballIcon from './assets/category-icons/basketball.svg';
import DisneyLorcanaIcon from './assets/category-icons/disney-lorcana.svg';
import FootballIcon from './assets/category-icons/football.svg';
import OnePieceIcon from './assets/category-icons/one-piece.svg';
import PokemonIcon from './assets/category-icons/pokemon.svg';
import RiftboundIcon from './assets/category-icons/riftbound.svg';
import SportsIcon from './assets/category-icons/sports.svg';
import WatchesIcon from './assets/category-icons/watches.svg';
import type {
  OpenedPacksRequest,
  PackCatalogueRequest,
} from './services/clients/CollectiblesApi.types';

export const rarityColors = {
  common: brandColor.grey400,
  uncommon: brandColor.purple300,
  rare: brandColor.orange300,
  epic: brandColor.lime100,
};

export const trendingPackOpensThreshold = 20_000;

export const gaugeRatioThresholds = [1, 1.5] as const;

export const homeCarouselPacksLimit = 10;

export const featuredPackTypesRequest = {
  sort: 'featured',
  window: '7d',
} satisfies PackCatalogueRequest;

export const epicHuntPackTypesRequest = {
  sort: 'epicRatio',
  order: 'desc',
  window: '7d',
} satisfies PackCatalogueRequest;

export const greatestHitsOpenedPacksRequest = {
  sort: 'insuredValue',
  order: 'desc',
  window: '30d',
  limit: 10,
} satisfies OpenedPacksRequest;

export const slabAspectRatio = 3 / 5;

export const collectorCryptUrl = 'https://collectorcrypt.com/';

export const packCategoryIcons: Partial<Record<string, typeof PokemonIcon>> = {
  pokemon: PokemonIcon,
  'one-piece': OnePieceIcon,
  sports: SportsIcon,
  watches: WatchesIcon,
  riftbound: RiftboundIcon,
  lorcana: DisneyLorcanaIcon,
  'disney-lorcana': DisneyLorcanaIcon,
  baseball: BaseballIcon,
  basketball: BasketballIcon,
  football: FootballIcon,
};

export const receivedAmountMarker = '\u0000';

export const minuteMs = 60 * 1000;

export const hourMs = 60 * minuteMs;

export const buybackWindowMs = 72 * hourMs;
