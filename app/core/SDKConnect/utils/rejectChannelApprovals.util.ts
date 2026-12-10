import { providerErrors } from '@metamask/rpc-errors';
import Engine from '../../Engine';

/**
 * Rejects every pending approval raised by an SDK v1 channel.
 * SDK v1 raises approvals with the bare channelId as the origin.
 *
 * @param channelId - The SDK channel id used as the approval origin.
 */
export const rejectChannelApprovals = (channelId: string) => {
  const { ApprovalController } = Engine.context;

  Object.values(ApprovalController.state.pendingApprovals)
    .filter((approval) => approval.origin === channelId)
    .forEach((approval) => {
      ApprovalController.rejectRequest(
        approval.id,
        providerErrors.userRejectedRequest(),
      );
    });
};

export default rejectChannelApprovals;
