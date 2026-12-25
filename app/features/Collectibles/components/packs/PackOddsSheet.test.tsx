import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { type SheetRef } from '#app/features/Collectibles/components/Sheet';
import { PackOddsSheet } from '#app/features/Collectibles/components/packs/PackOddsSheet';
import { createPack } from '#app/features/Collectibles/testUtils/packPartnerFixtures';
import type { CataloguePack } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';

const tierRanges = {
  epic: { start: '2000000000', end: '50000000000' },
  rare: { start: '200000000', end: '1999000000' },
  uncommon: { start: '60000000', end: '199000000' },
  common: { start: '15000000', end: '59000000' },
};

const pack = createPack({
  odds: {
    epic: 0.005,
    rare: 0.045,
    uncommon: 0.2,
    common: 0.75,
  },
  tierRanges,
});

function createSheetRef() {
  return { current: null as SheetRef | null };
}

describe('PackOddsSheet', () => {
  it('renders the title and all rarity rows with formatted odds and USD ranges', () => {
    render(<PackOddsSheet ref={createSheetRef()} pack={pack} />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.odds_by_rarity')),
    ).toBeOnTheScreen();

    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-epic`),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.rarity.epic')),
    ).toBeOnTheScreen();
    expect(screen.getByText('· 0.5%')).toBeOnTheScreen();
    expect(screen.getByText('$2,000–$50,000')).toBeOnTheScreen();

    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-rare`),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.rarity.rare')),
    ).toBeOnTheScreen();
    expect(screen.getByText('· 4.5%')).toBeOnTheScreen();
    expect(screen.getByText('$200–$1,999')).toBeOnTheScreen();

    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-uncommon`),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.rarity.uncommon')),
    ).toBeOnTheScreen();
    expect(screen.getByText('· 20%')).toBeOnTheScreen();
    expect(screen.getByText('$60–$199')).toBeOnTheScreen();

    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-common`),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.rarity.common')),
    ).toBeOnTheScreen();
    expect(screen.getByText('· 75%')).toBeOnTheScreen();
    expect(screen.getByText('$15–$59')).toBeOnTheScreen();
  });

  it('dismisses the sheet when the close button is pressed', () => {
    const sheetRef = createSheetRef();
    const dismiss = jest.fn();

    render(<PackOddsSheet ref={sheetRef} pack={pack} />);
    sheetRef.current = { present: jest.fn(), dismiss };

    fireEvent.press(screen.getByTestId(collectiblesTestIds.packOddsClose));

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('renders present rarity rows when a pack is missing a rarity entry', () => {
    const partialPack = createPack({
      odds: {
        epic: 0.005,
        rare: 0.045,
        uncommon: 0.2,
        common: 0.75,
      },
      tierRanges: {
        rare: tierRanges.rare,
        common: tierRanges.common,
      } as CataloguePack['tierRanges'],
    });

    render(<PackOddsSheet ref={createSheetRef()} pack={partialPack} />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.odds_by_rarity')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-rare`),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${collectiblesTestIds.packOddsRow}-common`),
    ).toBeOnTheScreen();
  });
});
