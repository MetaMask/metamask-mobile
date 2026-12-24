import React from 'react';
import { waitFor } from '@testing-library/react-native';

import { backgroundState } from '../../../../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../../../../util/test/renderWithProvider';
import {
  SignTypedDataMockType,
  generateStateSignTypedData,
  typedSignV4ConfirmationState,
  typedSignV4NFTConfirmationState,
} from '../../../../../../../../util/test/confirm-data-helpers';
import PermitSimulation from './typed-sign-permit';

jest.mock('../../../../../../../../core/Engine', () => ({
  context: {
    NetworkController: {
      findNetworkClientIdByChainId: () => 'mainnet',
    },
  },
}));

describe('PermitSimulation', () => {
  it('renders for Permit', async () => {
    const { getByText } = renderWithProvider(<PermitSimulation />, {
      state: typedSignV4ConfirmationState,
    });

    expect(getByText('Estimated changes')).toBeTruthy();
    expect(
      getByText(
        "You're giving the spender permission to spend this many tokens from your account.",
      ),
    ).toBeTruthy();
    expect(getByText('Spending cap')).toBeTruthy();
    expect(getByText('0xCcCCc...ccccC')).toBeTruthy();

    await waitFor(() => expect(getByText('3,000')).toBeTruthy());
  });

  it('renders null when no message data is found', async () => {
    const { queryByText } = renderWithProvider(<PermitSimulation />, {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
          },
        },
      },
    });
    expect(queryByText('Estimated changes')).toBeNull();
  });

  it('renders for DAI Revoke', async () => {
    const { getByText } = renderWithProvider(<PermitSimulation />, {
      state: generateStateSignTypedData(SignTypedDataMockType.DAI),
    });

    expect(getByText('Estimated changes')).toBeTruthy();
    expect(
      getByText(
        "You're removing someone's permission to spend tokens from your account.",
      ),
    ).toBeTruthy();
    expect(getByText('Revoke')).toBeTruthy();
    expect(getByText('0x6B175...71d0F')).toBeTruthy();
  });

  it('reads an undeclared "value" as absent on a DAI permit', async () => {
    const state = generateStateSignTypedData(SignTypedDataMockType.DAI);
    const [{ messageParams }] = Object.values(
      state.engine.backgroundState.SignatureController.signatureRequests,
    );
    const data = JSON.parse(messageParams.data as string);
    // The fixture's stray `tokenId` would render this as an NFT permit
    delete data.message.tokenId;
    data.message.allowed = true;
    data.message.value = '0';
    messageParams.data = JSON.stringify(data);

    const { getByText, queryByText } = renderWithProvider(
      <PermitSimulation />,
      { state },
    );

    expect(getByText('Spending cap')).toBeTruthy();
    expect(queryByText('Revoke')).toBeNull();
    await waitFor(() => expect(getByText('Unlimited')).toBeTruthy());
  });

  it('renders for Permit Batch', async () => {
    const { getByText } = renderWithProvider(<PermitSimulation />, {
      state: generateStateSignTypedData(SignTypedDataMockType.BATCH),
    });

    expect(
      getByText(
        "You're giving the spender permission to spend this many tokens from your account.",
      ),
    ).toBeTruthy();
    expect(getByText('Spending cap')).toBeTruthy();
    expect(getByText('0xA0b86...6eB48')).toBeTruthy();
    expect(getByText('0xb0B86...6EB48')).toBeTruthy();

    await waitFor(() => expect(getByText('1,461,501,637,3...')).toBeTruthy());
    await waitFor(() => expect(getByText('250')).toBeTruthy());
  });

  it('ignores an injected "value": "0" sibling on a Permit2 PermitBatch and renders as a spending cap', async () => {
    const { getByText, queryByText } = renderWithProvider(
      <PermitSimulation />,
      {
        state: generateStateSignTypedData(
          SignTypedDataMockType.BATCH_INJECTED_VALUE,
        ),
      },
    );

    expect(
      getByText(
        "You're giving the spender permission to spend this many tokens from your account.",
      ),
    ).toBeTruthy();
    expect(getByText('Spending cap')).toBeTruthy();
    expect(queryByText('Revoke')).toBeNull();
    expect(
      queryByText(
        "You're removing someone's permission to spend tokens from your account.",
      ),
    ).toBeNull();

    await waitFor(() => expect(getByText('1,461,501,637,3...')).toBeTruthy());
  });

  it('renders for Permit NFTs', async () => {
    const { getByText } = renderWithProvider(<PermitSimulation />, {
      state: typedSignV4NFTConfirmationState,
    });

    expect(
      getByText(
        "You're giving the spender permission to spend this many tokens from your account.",
      ),
    ).toBeTruthy();
    expect(getByText('Withdraw')).toBeTruthy();
    expect(getByText('0xC3644...1FE88')).toBeTruthy();

    await waitFor(() => expect(getByText('#3606393')).toBeTruthy());
  });
});
