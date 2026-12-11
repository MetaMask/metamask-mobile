import React from 'react';
import { ApprovalType } from '@metamask/controller-utils';
import {
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { waitFor } from '@testing-library/react-native';

import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  personalSignatureConfirmationState,
  stakingDepositConfirmationState,
} from '../../../../../util/test/confirm-data-helpers';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import NavigationService from '../../../../../core/NavigationService';

import { ConfirmRoot } from './confirm-root';

const STALE_PAY_TX_ID = 'stale-perps-deposit-id';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: {} }),
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: jest.fn(),
    dispatch: jest.fn(),
  }),
}));

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    rejectPendingApproval: jest.fn(),
  },
}));

const createStalePerpsDepositState = () => ({
  engine: {
    backgroundState: {
      ...backgroundState,
      ApprovalController: {
        pendingApprovals: {
          [STALE_PAY_TX_ID]: {
            id: STALE_PAY_TX_ID,
            origin: 'metamask',
            requestData: {
              from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
            },
            requestState: null,
            time: 1727282253048,
            type: ApprovalType.Transaction,
          },
        },
        pendingApprovalCount: 1,
        approvalFlows: [],
      },
      TransactionController: {
        transactions: [
          {
            chainId: '0x1' as const,
            id: STALE_PAY_TX_ID,
            networkClientId: 'mainnet',
            origin: 'metamask',
            status: TransactionStatus.unapproved,
            time: 1727282253048,
            txParams: {
              from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
            },
            type: TransactionType.perpsDeposit,
          },
        ],
      },
    },
  },
});

describe('Confirm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(NavigationService, 'getCurrentRoute')
      .mockReturnValue({ key: 'route-key', name: Routes.PERPS.MARKET_DETAILS });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('navigates to modal confirmation', async () => {
    renderWithProvider(<ConfirmRoot />, {
      state: personalSignatureConfirmationState,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith(
      Routes.CONFIRMATION_REQUEST_MODAL,
    );
  });

  it('does not navigate if confirmation is standalone', async () => {
    renderWithProvider(<ConfirmRoot />, {
      state: stakingDepositConfirmationState,
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('rejects a stale unapproved pay transaction when outside an active confirmation route', async () => {
    renderWithProvider(<ConfirmRoot />, {
      state: createStalePerpsDepositState(),
    });

    await waitFor(() => {
      expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
        STALE_PAY_TX_ID,
        expect.any(Error),
        expect.objectContaining({ ignoreMissing: true }),
      );
    });
  });
});
