/** Display-only assets; provider prices, odds and transaction data stay authoritative. */
export interface PackArtwork {
  readonly name?: string;
  readonly image: string;
  /** Dominant artwork hue using Replit's 48px palette sampling; decoration only. */
  readonly glowColor?: string;
}

const PACK_PARTNER_PREFIX = 'pack_partner:';
const PACK_ARTWORK_URL =
  'https://static.cx.metamask.io/collectibles/packs/pack_partner';

/** Partner pack IDs with published artwork. */
const PACK_METADATA: Readonly<
  Record<string, { name: string; glowColor: string }>
> = {
  anime_75: {
    name: 'Anime Amped Pack',
    glowColor: 'hsl(337, 92%, 55%)',
  },
  baseball_100: {
    name: 'Baseball Overdrive Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  baseball_250: {
    name: 'Baseball Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  basketball_100: {
    name: 'Basketball Overdrive Pack',
    glowColor: 'hsl(22, 92%, 55%)',
  },
  basketball_250: {
    name: 'Basketball Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  lorcana_50: {
    name: 'Disney Lorcana Charged Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  lorcana_100: {
    name: 'Disney Lorcana Overdrive Pack',
    glowColor: 'hsl(217, 92%, 55%)',
  },
  dragonball_50: {
    name: 'Dragon Ball Z Charged Pack',
    glowColor: 'hsl(22, 92%, 55%)',
  },
  dragonball_100: {
    name: 'Dragon Ball Z Overdrive Pack',
    glowColor: 'hsl(22, 92%, 55%)',
  },
  dragonball_250: {
    name: 'Dragon Ball Z Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  football_100: {
    name: 'Football Overdrive Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  football_250: {
    name: 'Football Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  onepiece_50: {
    name: 'One Piece Charged Pack',
    glowColor: 'hsl(187, 92%, 55%)',
  },
  onepiece_1000: {
    name: 'One Piece Exalted Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  onepiece_250: {
    name: 'One Piece Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  pokemon_50: {
    name: 'Pokémon Charged Pack',
    glowColor: 'hsl(67, 92%, 55%)',
  },
  pokemon_25: {
    name: 'Pokémon Core Pack',
    glowColor: 'hsl(217, 92%, 55%)',
  },
  pokemon_1000: {
    name: 'Pokémon Exalted Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  egengar_100: {
    name: 'Pokémon Gengar Pack',
    glowColor: 'hsl(277, 92%, 55%)',
  },
  ghost_50: {
    name: 'Pokémon Ghosts Pack',
    glowColor: 'hsl(262, 92%, 55%)',
  },
  pokemon_500: {
    name: 'Pokémon Iconic Pack',
    glowColor: 'hsl(202, 92%, 55%)',
  },
  pokemon_100: {
    name: 'Pokémon Overdrive Pack',
    glowColor: 'hsl(22, 92%, 55%)',
  },
  pokemon_2500: {
    name: 'Pokémon Paragon Pack',
    glowColor: 'hsl(262, 92%, 55%)',
  },
  pokemon_5000: {
    name: 'Pokémon Pinnacle Pack',
    glowColor: 'hsl(202, 92%, 55%)',
  },
  e10_10: {
    name: 'Pokémon PSA 10 Only Pack',
    glowColor: 'hsl(352, 92%, 55%)',
  },
  ghost_500: {
    name: 'Pokémon Spooky Pack',
    glowColor: 'hsl(22, 92%, 55%)',
  },
  pokemon_250: {
    name: 'Pokémon Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  riftbound_50: {
    name: 'Riftbound Charged Pack',
    glowColor: 'hsl(202, 92%, 55%)',
  },
  riftbound_100: {
    name: 'Riftbound Overdrive Pack',
    glowColor: 'hsl(217, 92%, 55%)',
  },
  riftbound_250: {
    name: 'Riftbound Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  soccer_50: {
    name: 'Soccer Charged Pack',
    glowColor: 'hsl(97, 92%, 55%)',
  },
  soccer_100: {
    name: 'Soccer Overdrive Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  soccer_250: {
    name: 'Soccer Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_50: {
    name: 'Sports Charged Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_25: {
    name: 'Sports Core Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_1000: {
    name: 'Sports Exalted Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_500: {
    name: 'Sports Iconic Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_100: {
    name: 'Sports Overdrive Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_2500: {
    name: 'Sports Paragon Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_5000: {
    name: 'Sports Pinnacle Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  sports_250: {
    name: 'Sports Supreme Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  ewatch_500: {
    name: 'Watches Iconic Pack',
    glowColor: 'hsl(37, 92%, 55%)',
  },
  ewatch_250: {
    name: 'Watches Supreme Pack',
    glowColor: 'hsl(217, 92%, 55%)',
  },
};

/** Unknown packs retain their API name and use the current Core illustration as a fallback. */
export function getCollectiblesPackArtwork(packType: string): PackArtwork {
  const code = packType.slice(PACK_PARTNER_PREFIX.length);
  if (
    packType.startsWith(PACK_PARTNER_PREFIX) &&
    Object.hasOwn(PACK_METADATA, code)
  ) {
    return {
      ...PACK_METADATA[code],
      image: `${PACK_ARTWORK_URL}/${code}.webp`,
    };
  }
  return { image: `${PACK_ARTWORK_URL}/pokemon_25.webp` };
}
