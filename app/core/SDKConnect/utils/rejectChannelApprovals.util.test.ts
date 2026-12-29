import { providerErrors } from '@metamask/rpc-errors';
import Engine from '../../Engine';
import { rejectChannelApprovals } from './rejectChannelApprovals.util';

jest.mock('../../Engine', () => ({
  context: {
    ApprovalController: {
      state: { pendingApprovals: {} },
      rejectRequest: jest.fn(),
    },
  },
}));

describe('rejectChannelApprovals', () => {
  const ApprovalController = Engine.context.ApprovalController as unknown as {
    state: { pendingApprovals: Record<string, unknown> };
    rejectRequest: jest.Mock;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    ApprovalController.state.pendingApprovals = {};
  });

  it('rejects the pending approvals raised by the channel', () => {
    ApprovalController.state.pendingApprovals = {
      a1: { id: 'a1', origin: 'channel1' },
      a2: { id: 'a2', origin: 'channel1' },
    };

    rejectChannelApprovals('channel1');

    expect(ApprovalController.rejectRequest).toHaveBeenCalledTimes(2);
    expect(ApprovalController.rejectRequest).toHaveBeenCalledWith(
      'a1',
      providerErrors.userRejectedRequest(),
    );
    expect(ApprovalController.rejectRequest).toHaveBeenCalledWith(
      'a2',
      providerErrors.userRejectedRequest(),
    );
  });

  it('leaves approvals from other origins pending', () => {
    ApprovalController.state.pendingApprovals = {
      a1: { id: 'a1', origin: 'channel2' },
      a2: { id: 'a2', origin: 'https://dapp.example' },
    };

    rejectChannelApprovals('channel1');

    expect(ApprovalController.rejectRequest).not.toHaveBeenCalled();
  });
});
