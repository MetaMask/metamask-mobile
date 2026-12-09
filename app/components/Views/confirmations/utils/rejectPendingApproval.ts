import { providerErrors } from '@metamask/rpc-errors';
import { createProjectLogger } from '@metamask/utils';
import Engine from '../../../../core/Engine';

const log = createProjectLogger('confirm-navigation');

/** Ask the controller to reject a pending approval. Its Redux row may outlive the request. */
export function rejectPendingApproval(id: string): void {
  try {
    Engine.context.ApprovalController.rejectRequest(
      id,
      providerErrors.userRejectedRequest(),
    );
  } catch {
    log('Failed to reject transaction', id);
  }
}
