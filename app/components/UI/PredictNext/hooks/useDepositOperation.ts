import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import Engine from '../../../../core/Engine';
import type { PredictFundingServiceDepositStatusReportedEvent } from '../services/PredictFundingService';
import type { PredictDepositOperation, PredictVenueId } from '../types';

const isOpenDeposit = (deposit: PredictDepositOperation): boolean =>
  deposit.status === 'awaiting_transfer' ||
  deposit.status === 'processing' ||
  deposit.status === 'under_review';

/**
 * Follows one deposit operation, seeded with the deposit the screen submitted.
 * Each status change the funding service reports for that operation ID
 * replaces it; other operations are ignored. While the deposit is open and the
 * screen is focused, the service is asked to read open deposits again. No
 * polling here: the service owns it.
 *
 * A status reported between submit and subscribe would be missed, so the
 * hook also reads this operation once after subscribing.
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
  const [deposit, setDeposit] = useState(initial);
  const initialRef = useRef(initial);

  useEffect(() => {
    const listener = (
      payload: PredictFundingServiceDepositStatusReportedEvent['payload'][0],
    ): void => {
      if (
        payload.venueId === venueId &&
        payload.deposit.operationId === operationId
      ) {
        setDeposit(payload.deposit);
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
    let isActive = true;
    if (isOpenDeposit(initialRef.current)) {
      try {
        Engine.controllerMessenger
          .call('PredictFundingService:getDeposit', venueId, operationId)
          ?.then((read) => {
            if (isActive && read.operationId === operationId) {
              setDeposit(read);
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

  const isOpen = isOpenDeposit(deposit);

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

  return deposit;
};
