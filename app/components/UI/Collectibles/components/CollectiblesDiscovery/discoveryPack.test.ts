import { createCard, createPack } from '../../views/testUtils';
import { resolveDiscoveryPack } from './discoveryPack';

const core = createPack({
  external_id: 'pokemon_25',
  price: '25000000',
  category: 'Pokemon',
});
const charged = createPack({
  external_id: 'pokemon_50',
  price: '50000000',
  category: 'Pokemon',
});
const card = {
  ...createCard(),
  cardId: 'MintA',
  name: 'Card',
  category: 'Pokemon',
};

describe('resolveDiscoveryPack', () => {
  it('uses the exact source instead of a cheaper category recommendation', () => {
    expect(
      resolveDiscoveryPack(card, [core, charged], 'pack_partner:pokemon_50'),
    ).toEqual({ source: charged, buyPack: charged });
  });

  it('resolves the observed opening when a historical card is selected from search', () => {
    const hit = { ...card, sourcePackType: 'pack_partner:pokemon_50' };

    const resolved = resolveDiscoveryPack(hit, [core, charged]);

    expect(resolved.source).toEqual(charged);
  });

  it('keeps a provider pool source when no indexed origin was supplied', () => {
    expect(
      resolveDiscoveryPack({ ...card, sourcePackType: charged.packType }, [
        core,
        charged,
      ]),
    ).toEqual({ source: charged, buyPack: charged });
  });

  it('offers the least expensive matching category without inventing provenance', () => {
    const packs = [charged, core];
    expect(resolveDiscoveryPack(card, packs)).toEqual({
      source: undefined,
      buyPack: core,
    });
    expect(packs).toEqual([charged, core]);
  });

  it('does not parse an opaque pack type or select an unrelated category', () => {
    expect(
      resolveDiscoveryPack(
        { ...card, category: 'Unknown' },
        [core],
        'another:pack_partner:pokemon_25',
      ),
    ).toEqual({ source: undefined, buyPack: undefined });
  });
});
