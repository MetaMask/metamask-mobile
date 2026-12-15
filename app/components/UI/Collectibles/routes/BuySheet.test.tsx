import React, { createRef } from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import devnetFixture from '#app/components/UI/Collectibles/services/clients/fixtures/devnet.json';
import { BuySheet } from './BuySheet';

const [{ pack: mockPack }] = devnetFixture.catalogue.items;
let mockPackTypeResult: { data?: typeof mockPack; isPending: boolean } = {
  data: mockPack,
  isPending: false,
};

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: () => mockPackTypeResult,
  }),
);

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('#app/core/redux/slices/bridge', () => ({
  ...jest.requireActual('#app/core/redux/slices/bridge'),
  selectSelectedSourceCaipChainIds: jest.fn().mockReturnValue(['eip155:1']),
}));

jest.mock('#app/hooks/usePayTokens', () => ({
  usePayTokens: () => [
    {
      ...jest.requireActual('#app/components/UI/PayWith/constants').usdcSolana,
      tokenFiatAmount: 10000,
    },
  ],
}));

jest.mock('#app/components/UI/PayWith/PayWithModal', () => ({
  PayWithModal: () => null,
}));

describe('BuySheet', () => {
  beforeEach(() => {
    mockPackTypeResult = { data: mockPack, isPending: false };
  });

  it('shows a skeleton while the pack is loading', () => {
    mockPackTypeResult = { data: undefined, isPending: true };

    render(<BuySheet ref={createRef()} packType={mockPack.packType} />);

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

    render(<BuySheet ref={createRef()} packType={mockPack.packType} />);

    expect(
      screen.getByText(strings('collectibles.buy_sheet.pack_unavailable')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.buySheetSkeleton),
    ).not.toBeOnTheScreen();
  });

  it('keeps the sheet open and shows the buy form once the pack loads', () => {
    mockPackTypeResult = { data: undefined, isPending: true };

    render(<BuySheet ref={createRef()} packType={mockPack.packType} />);
    mockPackTypeResult = { data: mockPack, isPending: false };
    screen.rerender(
      <BuySheet ref={createRef()} packType={mockPack.packType} />,
    );

    expect(screen.getByText(mockPack.name)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.buySheetSkeleton),
    ).not.toBeOnTheScreen();
  });
});
