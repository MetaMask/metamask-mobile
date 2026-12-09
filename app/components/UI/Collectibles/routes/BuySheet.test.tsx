import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import devnetFixture from '#app/components/UI/Collectibles/services/clients/fixtures/devnet.json';
import { BuySheet } from './BuySheet';

const mockGoBack = jest.fn();
const [{ pack: mockPack }] = devnetFixture.catalogue.items;
let mockPackTypeResult: { data?: typeof mockPack; isPending: boolean } = {
  data: mockPack,
  isPending: false,
};

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackType',
  () => ({
    useCollectiblesPackType: () => mockPackTypeResult,
  }),
);

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('#app/components/UI/QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({
    options: [
      {
        ...jest.requireActual('#app/components/UI/PayWith/constants')
          .usdcSolana,
        tokenFiatAmount: 10000,
      },
    ],
  }),
}));

jest.mock('#app/components/UI/PayWith/PayWithSheet', () => ({
  PayWithSheet: () => null,
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: { packType: mockPack.packType } }),
}));

describe('BuySheet', () => {
  beforeEach(() => {
    mockGoBack.mockClear();
    mockPackTypeResult = { data: mockPack, isPending: false };
  });

  it('shows the buy form with the pack name and USD price', () => {
    render(<BuySheet />);

    expect(screen.getByText(mockPack.name)).toBeOnTheScreen();
    expect(
      screen.getAllByText(
        getFormatters().formatCurrency(Number(mockPack.price) / 1e6, 'USD', {
          maximumFractionDigits: 0,
        }),
      ),
    ).toHaveLength(2);
    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows the pack buyback rate in the auto-buyback info', () => {
    render(<BuySheet />);

    fireEvent.press(
      screen.getByText(strings('collectibles.buy_sheet.auto_buyback')),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.auto_buyback_info', {
          rate: `${mockPack.instantBuybackPercent}%`,
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows a skeleton while the pack is loading', () => {
    mockPackTypeResult = { data: undefined, isPending: true };

    render(<BuySheet />);

    expect(
      screen.getByTestId(collectiblesTestIds.buySheetSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      ),
    ).not.toBeOnTheScreen();
  });

  it('shows an unavailable message when the pack is not in the catalogue', () => {
    mockPackTypeResult = { data: undefined, isPending: false };

    render(<BuySheet />);

    expect(
      screen.getByText(strings('collectibles.buy_sheet.pack_unavailable')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.buySheetSkeleton),
    ).not.toBeOnTheScreen();
  });

  it('goes back when the close button is pressed', async () => {
    render(<BuySheet />);

    fireEvent.press(screen.getByTestId(collectiblesTestIds.buySheetClose));

    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1));
  });

  it('goes back when the unavailable sheet is closed', async () => {
    mockPackTypeResult = { data: undefined, isPending: false };

    render(<BuySheet />);

    fireEvent.press(screen.getByTestId(collectiblesTestIds.buySheetClose));

    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1));
  });
});
