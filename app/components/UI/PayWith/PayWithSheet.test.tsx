import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import type { SheetRef } from '#app/components/UI/Collectibles/components/Sheet';
import { strings } from '../../../../locales/i18n';
import { PayWithSheet } from './PayWithSheet';

const mockToken = usdcSolanaAsset;

jest.mock('#app/components/UI/Collectibles/components/Sheet', () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const createRef = () => ({
  current: { present: jest.fn(), dismiss: jest.fn() } as SheetRef,
});

describe('PayWithSheet', () => {
  it('renders the sheet title', () => {
    render(<PayWithSheet ref={createRef()} tokens={[]} onSelect={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.buy_sheet.pay_with')),
    ).toBeOnTheScreen();
  });

  it('calls onSelect and dismisses the sheet when a token is chosen', () => {
    const ref = createRef();
    const onSelect = jest.fn();

    render(<PayWithSheet ref={ref} tokens={[mockToken]} onSelect={onSelect} />);

    fireEvent.press(screen.getByText(mockToken.metadata.name));

    expect(onSelect).toHaveBeenCalledWith(mockToken);
    expect(ref.current.dismiss).toHaveBeenCalled();
  });
});
