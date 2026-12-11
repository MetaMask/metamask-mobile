import React from 'react';
import { noop } from 'lodash';

import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { transferTransactionStateMock } from '../../../__mocks__/transfer-transaction-mock';
import { GasInput } from './gas-input';

describe('GasInput', () => {
  it('renders the gas title and input', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <GasInput onChange={noop} onErrorChange={noop} />,
      {
        state: transferTransactionStateMock,
      },
    );

    expect(getByText('Gas limit')).toBeOnTheScreen();
    expect(getByTestId('gas-input')).toBeOnTheScreen();
    expect(getByTestId('gas-input')).toHaveProp('value', '26190');
  });
});
