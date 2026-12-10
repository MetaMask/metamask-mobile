import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import Engine from '../../../../core/Engine';
import type { PredictFundingServiceDepositStatusReportedEvent } from '../services/PredictFundingService';
import type { PredictDepositOperation, PredictVenueId } from '../types';

const isOpenDeposit = (deposit: PredictDepositOperation): boolean =>
  deposit.status === 'awaiting_transfer' ||
  deposit.status === 'processing' ||
  deposit.status === 'under_review';

const isOneTimeNotice = (deposit: PredictDepositOperation): boolean =>
  deposit.status === 'failed' || deposit.status === 'cancelled';

/**
 * Follows one deposit operation, seeded with the deposit the screen submitted.
 * Each status change the funding service reports for that operation ID
 * replaces it; other operations are ignored. While the deposit is open and the
 * screen is focused, the service is asked to read open deposits again. No
 * polling here: the service owns it.
 *
 * A status reported between submit and subscribe would be missed, so the
 * hook also reads this operation once after subscribing. That read is dropped
 * once a report arrives: the service publishes each status once and can
 * return a stale answer it has already discarded.
 *
 * A `failed` or `cancelled` outcome shown on a focused screen is acknowledged,
 * so Home's status line doesn't show the same one-time notice again.
 *
 * Unlike `useDepositStatus`, this follows the given operation, not the
 * venue's primary deposit, and it keeps `completed` visible.
 */
export const useDepositOperation = (
  venueId: PredictVenueId,
  initial: PredictDepositOperation,
): PredictDepositOperation => {
  const isFocused = useIsFocused();
  const { operationId } = initial;
  const [followed, setFollowed] = useState({ venueId, deposit: initial });
  const initialRef = useRef(initial);

  // Declared before the subscription so it sees the current submitted deposit.
  useEffect(() => {
    initialRef.current = initial;
  });

  useEffect(() => {
    let isActive = true;
    let hasReport = false;
    const listener = (
      payload: PredictFundingServiceDepositStatusReportedEvent['payload'][0],
    ): void => {
      if (
        payload.venueId === venueId &&
        payload.deposit.operationId === operationId
      ) {
        hasReport = true;
        setFollowed({ venueId, deposit: payload.deposit });
      }
    };
    try {
      Engine.controllerMessenger.subscribe(
        'PredictFundingService:depositStatusReported',
        listener,
      );
    } catch {
      // Ignore when the service is unavailable (for example on a non-Kalshi Venue).
    }
    if (isOpenDeposit(initialRef.current)) {
      try {
        Engine.controllerMessenger
          .call('PredictFundingService:getDeposit', venueId, operationId)
          ?.then((read) => {
            if (isActive && !hasReport && read.operationId === operationId) {
              setFollowed({ venueId, deposit: read });
            }
          })
          .catch(() => undefined);
      } catch {
        // Ignore when the service is unavailable.
      }
    }
    return (): void => {
      isActive = false;
      try {
        Engine.controllerMessenger.unsubscribe(
          'PredictFundingService:depositStatusReported',
          listener,
        );
      } catch {
        // Ignore when the service is unavailable.
      }
    };
  }, [operationId, venueId]);

  // A new operation or venue starts from its own submitted deposit.
  const deposit =
    followed.venueId === venueId && followed.deposit.operationId === operationId
      ? followed.deposit
      : initial;
  const isOpen = isOpenDeposit(deposit);
  const noticeToAcknowledge =
    isFocused && isOneTimeNotice(deposit) ? deposit.operationId : null;

  useEffect(() => {
    if (!isFocused || !isOpen) {
      return;
    }
    try {
      Engine.controllerMessenger
        .call('PredictFundingService:refreshDepositStatus', venueId)
        ?.catch(() => undefined);
    } catch {
      // Ignore when the service is unavailable (for example on a non-Kalshi Venue).
    }
  }, [isFocused, isOpen, venueId]);

  useEffect(() => {
    if (!noticeToAcknowledge) {
      return;
    }
    try {
      Engine.controllerMessenger.call(
        'PredictFundingService:acknowledgeDepositNotice',
        venueId,
        noticeToAcknowledge,
      );
    } catch {
      // Ignore when the service is unavailable (for example on a non-Kalshi Venue).
    }
  }, [noticeToAcknowledge, venueId]);

  return deposit;
};
