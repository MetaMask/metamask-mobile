import React from 'react';
import { act, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { CollectiblesBuybackOfferTestIds } from '../../Collectibles.testIds';
import BuybackOffer from './BuybackOffer';

describe('BuybackOffer', () => {
  it('shows the checking state', () => {
    renderWithProvider(<BuybackOffer display={{ status: 'checking' }} />);

    expect(
      screen.getByTestId(CollectiblesBuybackOfferTestIds.CHECKING),
    ).toBeOnTheScreen();
  });

  it('shows the offer amount in USDC', () => {
    renderWithProvider(
      <BuybackOffer display={{ status: 'available', amount: '42500000' }} />,
    );

    expect(
      screen.getByTestId(CollectiblesBuybackOfferTestIds.AVAILABLE),
    ).toHaveTextContent('42.50 USDC');
    expect(screen.getByText('Instant buyback offer')).toBeOnTheScreen();
  });

  it('shows the time left from the partner deadline', () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00.000Z') });
    try {
      renderWithProvider(
        <BuybackOffer
          display={{
            status: 'available',
            amount: '42500000',
            expiresAt: Date.now() + 72 * 60 * 60_000,
          }}
        />,
      );

      expect(
        screen.getByTestId(CollectiblesBuybackOfferTestIds.TIME_LEFT),
      ).toHaveTextContent('72h left');
    } finally {
      jest.useRealTimers();
    }
  });

  it('replaces the offer when the window closes on screen', () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00.000Z') });
    try {
      renderWithProvider(
        <BuybackOffer
          display={{
            status: 'available',
            amount: '42500000',
            expiresAt: Date.now() + 30_000,
          }}
        />,
      );
      expect(
        screen.getByTestId(CollectiblesBuybackOfferTestIds.TIME_LEFT),
      ).toHaveTextContent('1m left');

      act(() => {
        jest.advanceTimersByTime(60_000);
      });

      expect(
        screen.getByTestId(CollectiblesBuybackOfferTestIds.EXPIRED),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CollectiblesBuybackOfferTestIds.AVAILABLE),
      ).not.toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows that no offer exists', () => {
    renderWithProvider(<BuybackOffer display={{ status: 'unavailable' }} />);

    expect(
      screen.getByTestId(CollectiblesBuybackOfferTestIds.UNAVAILABLE),
    ).toHaveTextContent('No buyback offer for this card.');
  });
});
