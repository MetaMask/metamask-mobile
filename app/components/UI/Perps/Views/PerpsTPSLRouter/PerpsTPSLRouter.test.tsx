import { render } from '@testing-library/react-native';
import React from 'react';
import PerpsTPSLRouter from './PerpsTPSLRouter';

jest.mock('../PerpsTPSLView/PerpsTPSLView', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () =>
      ReactActual.createElement(Text, { testID: 'tpsl-view' }, 'tpsl'),
  };
});

describe('PerpsTPSLRouter', () => {
  it('renders the TP/SL editor', () => {
    const { getByTestId } = render(<PerpsTPSLRouter />);

    expect(getByTestId('tpsl-view')).toBeOnTheScreen();
  });
});
