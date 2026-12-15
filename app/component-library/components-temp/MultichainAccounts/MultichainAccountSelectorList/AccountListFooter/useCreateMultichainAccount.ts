import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AccountWalletId } from '@metamask/account-api';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import {
  TraceName,
  TraceOperation,
  endTrace,
  trace,
} from '../../../../../util/trace';

interface Request {
  frame?: number;
  traceId?: string;
}

function finishTrace(request: Request): void {
  if (request.traceId) {
    endTrace({ name: TraceName.CreateMultichainAccount, id: request.traceId });
    request.traceId = undefined;
  }
}

/** The list owns accepted taps across footer removal and recycling. */
export function useCreateMultichainAccount() {
  const requests = useRef(new Map<AccountWalletId, Request>());
  const [creatingWallets, setCreatingWallets] = useState<
    ReadonlySet<AccountWalletId>
  >(() => new Set());

  const finishTraces = useCallback(() => {
    requests.current.forEach(finishTrace);
  }, []);

  useLayoutEffect(() => {
    const active = requests.current;
    return () => {
      active.forEach((request) => {
        if (request.frame !== undefined) {
          cancelAnimationFrame(request.frame);
        }
        finishTrace(request);
      });
      active.clear();
    };
  }, []);

  const createAccount = useCallback(
    (
      walletId: AccountWalletId,
      keyringId: string,
      onAccountCreated: (id: string) => void,
    ) => {
      const active = requests.current;
      if (active.has(walletId)) {
        return;
      }
      const request: Request = { traceId: uuidv4() };
      active.set(walletId, request);
      trace({
        name: TraceName.CreateMultichainAccount,
        op: TraceOperation.AccountCreate,
        id: request.traceId,
      });
      setCreatingWallets(new Set(active.keys()));

      const run = async () => {
        try {
          const group =
            await Engine.context.MultichainAccountService.createNextMultichainAccountGroup(
              { entropySource: keyringId },
            );
          if (group?.id && active.get(walletId) === request) {
            onAccountCreated(group.id);
          }
        } catch (error: unknown) {
          Logger.error(
            error as Error,
            'error while trying to add a new multichain account',
          );
        } finally {
          finishTrace(request);
          if (active.get(walletId) === request) {
            active.delete(walletId);
            setCreatingWallets(new Set(active.keys()));
          }
        }
      };

      // Give the loading indicator a frame to paint before creation starts.
      request.frame = requestAnimationFrame(() => {
        request.frame = undefined;
        if (active.get(walletId) === request) {
          void run();
        }
      });
    },
    [],
  );

  return { createAccount, creatingWallets, finishTraces };
}
