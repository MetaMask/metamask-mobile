import { render } from '@testing-library/react-native';
import React from 'react';
import PerpsTPSLRouter from './PerpsTPSLRouter';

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

describe('PerpsTPSLRouter', () => {
  it('renders the TP/SL editor as a sheet', () => {
    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-sheet')).toBeOnTheScreen();
  });
});
