import { getCollectiblesPackArtwork } from './packArtwork';
describe('Collectibles pack artwork', () => {
  it.each([
    ['pokemon_25', 'Pokémon Core Pack'],
    ['pokemon_50', 'Pokémon Charged Pack'],
    ['pokemon_2500', 'Pokémon Paragon Pack'],
    ['onepiece_50', 'One Piece Charged Pack'],
  ])('resolves %s by its explicit provider identity', (code, name) => {
    const packType = `pack_partner:${code}`;

    const artwork = getCollectiblesPackArtwork(packType);

    expect(artwork).toEqual({
      name,
      image: `https://static.cx.metamask.io/collectibles/packs/pack_partner/${code}.webp`,
      glowColor: expect.any(String),
    });
  });

  it.each([
    'pack_partner:future_pack_75',
    'pack_partner:sealed_80',
    'another_provider:pokemon_50',
    '',
    '__proto__',
    'constructor',
  ])('leaves the API title unchanged for unmapped identity %s', (packType) => {
    const artwork = getCollectiblesPackArtwork(packType);

    expect(artwork).toEqual({
      image:
        'https://static.cx.metamask.io/collectibles/packs/pack_partner/pokemon_25.webp',
    });
  });
});
