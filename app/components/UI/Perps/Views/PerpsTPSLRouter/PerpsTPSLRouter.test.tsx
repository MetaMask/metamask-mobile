import { render } from '@testing-library/react-native';
import React from 'react';
import { useRoute } from '@react-navigation/native';
import PerpsTPSLRouter from './PerpsTPSLRouter';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: jest.fn(),
}));

// Stubbed down to the variant prop, which is all the router decides.
jest.mock('../PerpsTPSLView/PerpsTPSLView', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ variant = 'screen' }: { variant?: string }) =>
      ReactActual.createElement(Text, { testID: `tpsl-${variant}` }, variant),
  };
});

const useRouteMock = useRoute as jest.MockedFunction<typeof useRoute>;

const position = { symbol: 'ETH' };

describe('PerpsTPSLRouter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the sheet when the caller asks for it', () => {
    useRouteMock.mockReturnValue({
      params: { position, useBottomSheet: true },
    } as never);

    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-sheet')).toBeOnTheScreen();
  });

  it('renders the screen for a position edit without the param', () => {
    useRouteMock.mockReturnValue({ params: { position } } as never);

    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-screen')).toBeOnTheScreen();
  });

  it('keeps the Lite order flow on the screen', () => {
    // Lite omits the param: its order flow already runs inside the trade sheet,
    // so converting it would stack a sheet on a sheet.
    useRouteMock.mockReturnValue({ params: { asset: 'ETH' } } as never);

    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-screen')).toBeOnTheScreen();
  });

  it('renders the sheet for a Pro order placement', () => {
    // Pro's order form is an inline panel, so it passes the param with no
    // position attached.
    useRouteMock.mockReturnValue({
      params: {
        asset: 'ETH',
        direction: 'long',
        orderType: 'market',
        leverage: 5,
        amount: '100',
        useBottomSheet: true,
      },
    } as never);

    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-sheet')).toBeOnTheScreen();
  });
});
