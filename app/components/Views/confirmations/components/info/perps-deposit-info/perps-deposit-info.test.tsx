import React from 'react';
import {
  InitializationState,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';
import { CHAIN_IDS, TransactionType } from '@metamask/transaction-controller';

import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { useParams } from '../../../../../../util/navigation/navUtils';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import {
  ARBITRUM_USDC,
  MAINNET_USDC,
  PERPS_CURRENCY,
} from '../../../constants/perps';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import useNavbar from '../../../hooks/ui/useNavbar';
import { PayWithOption } from '../../confirm/confirm-component';
import { CustomAmountInfo } from '../custom-amount-info';
import { PerpsDepositInfo } from './perps-deposit-info';

jest.mock('../../../../../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
  },
}));
jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../../hooks/tokens/useAddToken');
jest.mock('../../../hooks/pay/useDefaultPaySelectedSection');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../../util/navigation/navUtils'),
  useParams: jest.fn(),
}));
jest.mock('../custom-amount-info', () => ({
  CustomAmountInfo: jest.fn(() => null),
}));

function renderComponent({
  exchangeAccountStatuses = {},
  initializationState = InitializationState.Initialized,
}: {
  exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
  initializationState?: InitializationState;
} = {}) {
  return renderWithProvider(<PerpsDepositInfo />, {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          PerpsController: {
            ...backgroundState.PerpsController,
            exchangeAccountStatuses,
            initializationState,
          },
        },
      },
    },
  });
}

describe('PerpsDepositInfo', () => {
  const mockControllerMessengerCall = jest.mocked(
    Engine.controllerMessenger.call,
  );
  const mockUseNavbar = jest.mocked(useNavbar);
  const mockUseAddToken = jest.mocked(useAddToken);
  const mockUseParams = jest.mocked(useParams);
  const mockCustomAmountInfo = jest.mocked(CustomAmountInfo);
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParams.mockReturnValue({});
    mockUseTransactionMetadataRequest.mockReturnValue({
      type: TransactionType.perpsLighterDeposit,
      txParams: { from: '0x123', to: '0x123' },
    } as never);
    mockControllerMessengerCall.mockReturnValue({
      isDepositAccountCreation: false,
    });
  });

  it('sets navbar title to default perps deposit title', () => {
    renderComponent();

    expect(mockUseNavbar).toHaveBeenCalledWith(
      strings('confirm.title.perps_deposit'),
    );
  });

  it('sets navbar title to "Send to Perps" when payWithOption is MoneyAccount', () => {
    mockUseParams.mockReturnValue({
      payWithOption: PayWithOption.MoneyAccount,
    });

    renderComponent();

    expect(mockUseNavbar).toHaveBeenCalledWith(strings('perps.send_to_perps'));
  });

  it('registers Arbitrum USDC token', () => {
    renderComponent();

    expect(mockUseAddToken).toHaveBeenCalledWith({
      chainId: CHAIN_IDS.ARBITRUM,
      decimals: ARBITRUM_USDC.decimals,
      name: ARBITRUM_USDC.name,
      symbol: ARBITRUM_USDC.symbol,
      tokenAddress: ARBITRUM_USDC.address,
    });
  });

  it('registers mainnet USDC when the transaction targets mainnet', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      chainId: CHAIN_IDS.MAINNET,
      type: TransactionType.perpsLighterDeposit,
      txParams: { from: '0x123' },
    } as never);

    renderComponent();

    expect(mockUseAddToken).toHaveBeenCalledWith({
      chainId: CHAIN_IDS.MAINNET,
      decimals: MAINNET_USDC.decimals,
      name: MAINNET_USDC.name,
      symbol: MAINNET_USDC.symbol,
      tokenAddress: MAINNET_USDC.address,
    });
  });

  it('does not register mainnet USDC when the transaction does not target mainnet', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      chainId: CHAIN_IDS.ARBITRUM,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0x123' },
    } as never);

    renderComponent();

    expect(mockUseAddToken).toHaveBeenCalledTimes(1);
    expect(mockUseAddToken).not.toHaveBeenCalledWith(
      expect.objectContaining({ chainId: CHAIN_IDS.MAINNET }),
    );
  });

  it('renders CustomAmountInfo with perps currency', () => {
    renderComponent();

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ currency: PERPS_CURRENCY }),
      undefined,
    );
  });

  it('calls useDefaultPaySelectedSection', () => {
    renderComponent();

    expect(useDefaultPaySelectedSection).toHaveBeenCalled();
  });

  describe('hasMax prop', () => {
    const LIGHTER_DEPOSIT_DATA = '0x8a857083';

    it('passes hasMax:false when PerpsController reports account creation', () => {
      mockControllerMessengerCall.mockReturnValue({
        isDepositAccountCreation: true,
      });
      mockUseTransactionMetadataRequest.mockReturnValue({
        type: TransactionType.perpsLighterDeposit,
        txParams: { from: '0x123' },
        nestedTransactions: [
          { to: '0xusdc', data: '0x095ea7b3' },
          { to: '0xlighter', data: LIGHTER_DEPOSIT_DATA },
        ],
      } as never);

      renderComponent();

      expect(mockControllerMessengerCall).toHaveBeenCalledWith(
        'PerpsController:isDepositAccountCreation',
        {
          nestedCalls: [
            { data: '0x095ea7b3', to: '0xusdc', value: '0x0' },
            { data: LIGHTER_DEPOSIT_DATA, to: '0xlighter', value: '0x0' },
          ],
          providerId: 'lighter',
        },
      );
      expect(mockCustomAmountInfo).toHaveBeenCalledWith(
        expect.objectContaining({ hasMax: false }),
        undefined,
      );
    });

    it('passes hasMax:false for a draft when Lighter account is unregistered', () => {
      mockUseTransactionMetadataRequest.mockReturnValue({
        type: TransactionType.perpsLighterDeposit,
        txParams: { from: '0x123', to: '0x123' },
      } as never);

      renderComponent({
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0x123',
            registered: false,
            status: 'ready',
            updatedAt: 1,
          },
        },
      });

      expect(mockCustomAmountInfo).toHaveBeenCalledWith(
        expect.objectContaining({ hasMax: false, resetOnZero: false }),
        undefined,
      );
    });

    it('passes hasMax:true and resetOnZero:true for a built deposit into an existing Lighter account', () => {
      mockUseTransactionMetadataRequest.mockReturnValue({
        type: TransactionType.perpsLighterDeposit,
        requiredAssets: [
          {
            address: MAINNET_USDC.address,
            amount: '0x989680',
            assetId: 'lighter:mainnet/perps:usdc',
            standard: 'erc20',
          },
        ],
        txParams: { from: '0x123', to: '0x123' },
      } as never);

      renderComponent({
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0x123',
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
      });

      expect(mockCustomAmountInfo).toHaveBeenCalledWith(
        expect.objectContaining({ hasMax: true, resetOnZero: true }),
        undefined,
      );
    });
  });
});
