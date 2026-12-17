/**
 * Component-view coverage for Glamsterdam (Amsterdam hardfork: EIP-2780 intrinsic
 * gas changes & EIP-8037 state-gas pricing) across confirmation gas fee UI, alerts,
 * custom gas modals, and transaction types (MMQA-2656).
 */
import '../../../../../../../../tests/component-view/mocks';
import {
  renderConfirmationGasView,
  renderTransactionBatchGasView,
  updateConfirmationGasInStore,
  updateTransactionBatchGasInStore,
} from '../../../../../../../../tests/component-view/renderers/confirmationGas';
import { CONFIRMATION_GAS_FIXTURE } from '../../../../../../../../tests/component-view/presets/confirmationGas';
import { describeForPlatforms } from '../../../../../../../../tests/component-view/platform';
import {
  AlertModalSelectorsIDs,
  AlertTypeIDs,
  ConfirmationFooterSelectorIDs,
  ConfirmationRowComponentIDs,
  GasModalSelectorsIDs,
} from '../../../../ConfirmationView.testIds';
import { fireEvent, waitFor } from '@testing-library/react-native';
import {
  GasFeeEstimateLevel,
  TransactionEnvelopeType,
  TransactionType,
  UserFeeLevel,
} from '@metamask/transaction-controller';
import Engine from '../../../../../../../core/Engine';
import { strings } from '../../../../../../../../locales/i18n';

// Realistic Amsterdam / Prague gas limits (see PR #40833 & EIP-2780 / EIP-8037)
const GAS_BELOW_EIP_2780_FLOOR_HEX = '0x2edf'; // 11,999
const GAS_EIP_2780_SELF_TRANSFER_HEX = '0x2ee0'; // 12,000 (EIP-2780 floor)
const GAS_LEGACY_SIMPLE_SEND_HEX = '0x5208'; // 21,000 (Prague native transfer)
const GAS_AMSTERDAM_NEW_ACCOUNT_HEX = '0x31f38'; // 204,600 (EIP-8037 transfer to unfunded account)
const GAS_AMSTERDAM_CONTRACT_DEPLOY_HEX = '0x16e360'; // 1,500,000 (~7x EIP-8037 deployment)
const GAS_ABOVE_EIP_7825_CAP_HEX = '0x1000001'; // 16,777,217 (2^24 + 1; upper cap deferred to node)
const GAS_AMSTERDAM_7702_UPGRADE_HEX = '0xe2cd'; // 58,061 (measured 7702 upgrade, zero headroom)
const GAS_7702_UPGRADE_WITH_HEADROOM_HEX = '0x124f8'; // 75,000
const GAS_PRAGUE_7702_BATCH_HEX = '0x9d07'; // 40,199 (measured Prague 7702 batch)
const GAS_AMSTERDAM_TX_BATCH_HEX = '0x41266'; // 266,854 (EIP-5792 batch)

// Balance for EIP-8037 insufficient-funds transition:
// value (0.001 ETH) + 21,000 * 25 Gwei (0.000525 ETH) = 0.001525 ETH <= 0.003 ETH (affordable on Prague)
// value (0.001 ETH) + 204,600 * 25 Gwei (0.005115 ETH) = 0.006115 ETH > 0.003 ETH (insufficient on Amsterdam)
const BALANCE_SUFFICIENT_FOR_PRAGUE_ONLY_ETH = '0.003';

/**
 * Waits for both GasFeesDetailsRow's outer simulation load (signaled by the
 * Speed row, which mounts only after ClickableEstimationInfo swaps in) and the
 * inner EstimationInfo fee text to settle before pressing the fee row.
 */
async function waitForEditableGasFee(
  getByText: (text: string) => unknown,
  expectedFee: string,
): Promise<void> {
  await waitFor(() => {
    expect(
      getByText(strings('transactions.gas_modal.speed')),
    ).toBeOnTheScreen();
    expect(getByText(expectedFee)).toBeOnTheScreen();
  });
}

type GasViewQueries = Pick<
  ReturnType<typeof renderConfirmationGasView>,
  'getByText' | 'getByTestId' | 'queryByTestId'
>;

/**
 * Presses the fee row until the gas fee modal shows `modalOptionTestId`.
 * EstimationInfo runs its own balance-change lookup, so the fee text can turn
 * back into a skeleton right after it first appears; a single
 * find-then-press would miss it.
 */
async function openGasFeeModal(
  { getByText, getByTestId, queryByTestId }: GasViewQueries,
  expectedFee: string,
  modalOptionTestId: string,
): Promise<void> {
  await waitForEditableGasFee(getByText, expectedFee);
  await waitFor(() => {
    if (!queryByTestId(modalOptionTestId)) {
      fireEvent.press(getByText(expectedFee));
    }
    expect(getByTestId(modalOptionTestId)).toBeOnTheScreen();
  });
}

describeForPlatforms('Glamsterdam gas fee confirmation UI (MMQA-2656)', () => {
  let getNetworkConfigSpy: jest.SpyInstance;
  let updateGasFeesSpy: jest.SpyInstance;
  let setAdvancedGasFeeSpy: jest.SpyInstance;
  let originalEngineState: Record<string, unknown> | undefined;

  beforeEach(() => {
    const engineSingleton = Engine as unknown as {
      state?: Record<string, unknown>;
    };
    originalEngineState = engineSingleton.state;

    getNetworkConfigSpy = jest
      .spyOn(
        Engine.context.NetworkController,
        'getNetworkConfigurationByNetworkClientId',
      )
      .mockReturnValue({
        blockExplorerUrls: [],
        chainId: CONFIRMATION_GAS_FIXTURE.MAINNET_CHAIN_ID,
        defaultRpcEndpointIndex: 0,
        nativeCurrency: 'ETH',
        name: 'Ethereum Mainnet',
        rpcEndpoints: [],
      });

    updateGasFeesSpy = jest.spyOn(
      Engine.context.TransactionController,
      'updateTransactionGasFees',
    );
    updateGasFeesSpy.mockReset();

    setAdvancedGasFeeSpy = jest.spyOn(
      Engine.context.PreferencesController,
      'setAdvancedGasFee',
    );
    setAdvancedGasFeeSpy.mockReset();
  });

  afterEach(() => {
    const engineSingleton = Engine as unknown as {
      state?: Record<string, unknown>;
    };
    engineSingleton.state = originalEngineState;
    getNetworkConfigSpy.mockRestore();
    updateGasFeesSpy.mockRestore();
    setAdvancedGasFeeSpy.mockRestore();
  });

  describe('EIP-2780 intrinsic gas floor (12,000 gas)', () => {
    it('blocks confirm below 12,000, rejects 11999 in Advanced EIP-1559 modal, and unblocks after saving 12000', async () => {
      const { getByTestId, getByText, queryByTestId, queryByText, store } =
        renderConfirmationGasView({
          gas: GAS_BELOW_EIP_2780_FLOOR_HEX,
          screenName: 'GlamsterdamEip2780Floor',
        });

      await waitFor(() => {
        expect(getByTestId(AlertTypeIDs.INLINE_ALERT)).toBeOnTheScreen();
      });
      await waitForEditableGasFee(getByText, '$0.50');
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(
        getByText(strings('alert_system.review_alerts')),
      ).toBeOnTheScreen();

      // Open the Low gas limit alert modal and verify EIP-2780 floor copy
      fireEvent.press(getByTestId(AlertTypeIDs.INLINE_ALERT));

      await waitFor(() => {
        expect(
          getByText(strings('alert_system.gas_limit_below_minimum.title')),
        ).toBeOnTheScreen();
      });
      expect(
        getByText(strings('alert_system.gas_limit_below_minimum.message')),
      ).toBeOnTheScreen();

      // Close alert modal and open Advanced EIP-1559 modal via network fee row
      fireEvent.press(
        getByTestId(AlertModalSelectorsIDs.ALERT_MODAL_ACKNOWLEDGE_BUTTON),
      );
      await waitFor(() => {
        expect(
          queryByText(strings('alert_system.gas_limit_below_minimum.title')),
        ).not.toBeOnTheScreen();
      });

      await openGasFeeModal(
        { getByText, getByTestId, queryByTestId },
        '$0.50',
        GasModalSelectorsIDs.GAS_OPTION_ADVANCED,
      );

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      // Entering 11999 triggers the EIP-2780 validation error and blocks Save
      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '11999',
      );
      await waitFor(() => {
        expect(
          getByText(strings('transactions.gas_modal.gas_limit_below_minimum')),
        ).toBeOnTheScreen();
      });
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));
      expect(updateGasFeesSpy).not.toHaveBeenCalled();

      // Entering 12000 (EIP-2780 floor) clears the error and saves 0x2ee0
      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '12000',
      );
      await waitFor(() => {
        expect(
          queryByText(
            strings('transactions.gas_modal.gas_limit_below_minimum'),
          ),
        ).not.toBeOnTheScreen();
      });

      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        CONFIRMATION_GAS_FIXTURE.TX_ID,
        expect.objectContaining({
          gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );

      // Simulate TransactionController updating state with 0x2ee0 (12,000)
      updateConfirmationGasInStore(store, {
        gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
        gasLimitNoBuffer: GAS_EIP_2780_SELF_TRANSFER_HEX,
        userFeeLevel: UserFeeLevel.CUSTOM,
      });

      await waitFor(() => {
        expect(queryByTestId(AlertTypeIDs.INLINE_ALERT)).not.toBeOnTheScreen();
      });
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeEnabled();
      expect(getByText(strings('confirm.confirm'))).toBeOnTheScreen();
    });

    it('enforces the 12,000 gas floor in AdvancedGasPriceModal for legacy transactions', async () => {
      const { getByTestId, getByText, queryByTestId, queryByText } =
        renderConfirmationGasView({
          gas: GAS_LEGACY_SIMPLE_SEND_HEX,
          envelopeType: TransactionEnvelopeType.legacy,
          screenName: 'GlamsterdamLegacyGasModal',
        });

      await openGasFeeModal(
        { getByText, getByTestId, queryByTestId },
        '$0.84',
        GasModalSelectorsIDs.GAS_OPTION_ADVANCED,
      );

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON),
        ).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '11999',
      );
      await waitFor(() => {
        expect(
          getByText(strings('transactions.gas_modal.gas_limit_below_minimum')),
        ).toBeOnTheScreen();
      });
      expect(
        getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON),
      ).toBeDisabled();

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '12000',
      );
      await waitFor(() => {
        expect(
          queryByText(
            strings('transactions.gas_modal.gas_limit_below_minimum'),
          ),
        ).not.toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        CONFIRMATION_GAS_FIXTURE.TX_ID,
        expect.objectContaining({
          gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
      expect(setAdvancedGasFeeSpy).toHaveBeenCalledWith({
        account: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
        chainId: CONFIRMATION_GAS_FIXTURE.MAINNET_CHAIN_ID,
        gasFeePreferences: {
          userFeeLevel: UserFeeLevel.CUSTOM,
          gasPrice: '20',
        },
      });
    });
  });

  describe('EIP-8037 state-gas pricing on simple send', () => {
    it('updates estimated network fee from EIP-2780 self-transfer (12,000) to EIP-8037 new account (204,600) and applies High speed', async () => {
      const { getByTestId, getByText, queryByTestId, store } =
        renderConfirmationGasView({
          gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
          screenName: 'GlamsterdamSimpleSendScaling',
        });

      await waitForEditableGasFee(getByText, '$0.50');

      updateConfirmationGasInStore(store, {
        gas: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
        gasLimitNoBuffer: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
      });

      await openGasFeeModal(
        { getByText, getByTestId, queryByTestId },
        '$8.59',
        GasModalSelectorsIDs.GAS_OPTION_HIGH,
      );

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_HIGH));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        CONFIRMATION_GAS_FIXTURE.TX_ID,
        {
          userFeeLevel: GasFeeEstimateLevel.High,
        },
      );
    });

    it('raises blocking insufficient funds alert when gas jumps from Prague (21,000) to Amsterdam new-account (204,600)', async () => {
      const { getByTestId, getByText, queryByTestId, store } =
        renderConfirmationGasView({
          gas: GAS_LEGACY_SIMPLE_SEND_HEX,
          balanceEth: BALANCE_SUFFICIENT_FOR_PRAGUE_ONLY_ETH,
          valueHex: CONFIRMATION_GAS_FIXTURE.SEND_VALUE_SMALL_HEX,
          screenName: 'GlamsterdamInsufficientBalance',
        });

      await waitFor(() => {
        expect(getByText('$0.88')).toBeOnTheScreen();
      });
      expect(queryByTestId(AlertTypeIDs.INLINE_ALERT)).not.toBeOnTheScreen();
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeEnabled();

      // Increase gas to EIP-8037 new-account cost (204,600): max fee now exceeds 0.003 ETH balance
      updateConfirmationGasInStore(store, {
        gas: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
        gasLimitNoBuffer: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
      });

      await waitFor(() => {
        expect(getByTestId(AlertTypeIDs.INLINE_ALERT)).toBeOnTheScreen();
      });
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      fireEvent.press(getByTestId(AlertTypeIDs.INLINE_ALERT));

      await waitFor(() => {
        expect(
          getByText(strings('alert_system.insufficient_balance.title')),
        ).toBeOnTheScreen();
      });
    });
  });

  describe('EIP-8037 high-gas contract deployment', () => {
    it('renders ~7x Amsterdam contract deployment fee (1,500,000 gas) and defers chain-specific upper limits (16,777,217) to the node', async () => {
      const { getByTestId, getByText, queryByTestId } =
        renderConfirmationGasView({
          type: TransactionType.deployContract,
          gas: GAS_AMSTERDAM_CONTRACT_DEPLOY_HEX,
          extraTxParams: {
            to: undefined,
            data: '0x6080604052',
            value: '0x0',
          },
          screenName: 'GlamsterdamContractDeployment',
        });

      await openGasFeeModal(
        { getByText, getByTestId, queryByTestId },
        '$63',
        GasModalSelectorsIDs.GAS_OPTION_ADVANCED,
      );

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '16777217',
      );
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        CONFIRMATION_GAS_FIXTURE.TX_ID,
        expect.objectContaining({
          gas: GAS_ABOVE_EIP_7825_CAP_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
    });
  });

  describe('EIP-7702 and EIP-5792 batch transactions on Amsterdam', () => {
    it('renders Amsterdam 7702 upgrade fee (58,061 gas) and allows saving custom headroom (75,000)', async () => {
      const { getByTestId, getByText, queryByTestId } =
        renderConfirmationGasView({
          type: TransactionType.batch,
          gas: GAS_AMSTERDAM_7702_UPGRADE_HEX,
          envelopeType: TransactionEnvelopeType.setCode,
          extraTxParams: {
            to: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
            value: '0x0',
            data: '0x',
            authorizationList: [
              { address: '0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B' },
            ],
          },
          screenName: 'Glamsterdam7702Upgrade',
        });

      await openGasFeeModal(
        { getByText, getByTestId, queryByTestId },
        '$2.44',
        GasModalSelectorsIDs.GAS_OPTION_ADVANCED,
      );

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '75000',
      );
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        CONFIRMATION_GAS_FIXTURE.TX_ID,
        expect.objectContaining({
          gas: GAS_7702_UPGRADE_WITH_HEADROOM_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
    });

    it('renders and updates EIP-5792 TransactionBatch gas fee on Amsterdam with editing disabled', async () => {
      const { getByTestId, getByText, queryByTestId, store } =
        renderTransactionBatchGasView(
          GAS_PRAGUE_7702_BATCH_HEX,
          'GlamsterdamTransactionBatch',
        );

      await waitFor(() => {
        expect(
          getByTestId(ConfirmationRowComponentIDs.GAS_FEES_DETAILS),
        ).toBeOnTheScreen();
        expect(getByText('$1.69')).toBeOnTheScreen();
      });

      updateTransactionBatchGasInStore(store, GAS_AMSTERDAM_TX_BATCH_HEX);

      await waitFor(() => {
        expect(getByText('$11.21')).toBeOnTheScreen();
      });

      // disableUpdate prevents opening the edit modal on batch confirmations
      fireEvent.press(getByText('$11.21'));
      expect(
        queryByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
      ).not.toBeOnTheScreen();
    });
  });
});
