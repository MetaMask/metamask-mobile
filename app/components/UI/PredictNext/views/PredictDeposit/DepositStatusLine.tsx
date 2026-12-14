import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, TouchableOpacity } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import { isOneTimeDepositNotice, type DepositRefusal } from '../../funding';
import { DEFAULT_DEPOSIT_ADDRESS_POLL_INTERVAL_MS } from '../../funding/deposit/depositEngine';
import { useDepositStatus } from '../../hooks/useDepositStatus';
import type {
  PredictDepositOperation,
  PredictHex,
  PredictVenueId,
} from '../../types';
import {
  copySupportReference,
  getSupportReference,
} from '../../utils/depositSupportReference';
import { DepositInProgressSheet } from './internal/DepositInProgressSheet';
import {
  depositRefusalMessage,
  depositRefusalNotice,
} from './internal/depositRefusalNotice';
import { useDepositEnvironment } from './internal/DepositEnvironment';
import { useDepositFlow } from './internal/useDepositFlow';

// A BodySm line is 22pt tall; 11pt above and below makes a 44pt target.
const STATUS_LINE_HIT_SLOP = { top: 11, bottom: 11 };
// The copy icon is 12pt wide; 16pt on each side makes a 44pt target.
const COPY_ICON_HIT_SLOP = { ...STATUS_LINE_HIT_SLOP, left: 16, right: 16 };

const styles = StyleSheet.create({
  referenceText: {
    writingDirection: 'ltr',
  },
});

interface DepositStatusLineProps {
  venueId: PredictVenueId;
  testID: string;
}

const statusCopy = (
  deposit: PredictDepositOperation,
): { label: string; color: TextColor; supportReference?: string } | null => {
  switch (deposit.status) {
    case 'awaiting_transfer':
      return {
        label: strings('predict_next.deposit.status.awaiting_transfer'),
        color: TextColor.PrimaryDefault,
      };
    case 'processing':
      return {
        label: strings('predict_next.deposit.status.processing'),
        color: TextColor.TextAlternative,
      };
    case 'under_review': {
      const supportReference = getSupportReference(deposit);
      return {
        label: strings('predict_next.deposit.status.under_review', {
          reference: supportReference,
        }),
        color: TextColor.WarningDefault,
        supportReference,
      };
    }
    case 'failed':
      return {
        label: strings('predict_next.deposit.status.failed'),
        color: TextColor.ErrorDefault,
      };
    case 'cancelled':
      return {
        label: strings('predict_next.deposit.status.cancelled'),
        color: TextColor.TextAlternative,
      };
    default:
      return null;
  }
};

const isAnnouncedStatus = (deposit: PredictDepositOperation): boolean =>
  deposit.status === 'processing' ||
  deposit.status === 'under_review' ||
  isOneTimeDepositNotice(deposit);

/**
 * The status line swaps its text in place, and iOS VoiceOver ignores
 * `accessibilityLiveRegion`, so changes are announced explicitly. Only the
 * focused surface announces, because Home stays mounted under Portfolio. An
 * open status already showing on mount is not announced; a `failed` or
 * `cancelled` notice is, because it is shown once and then cleared.
 */
const useDepositStatusAnnouncement = (
  deposit: PredictDepositOperation | null,
  label: string | undefined,
): void => {
  const isFocused = useIsFocused();
  const statusKey = deposit ? `${deposit.operationId}:${deposit.status}` : null;
  const previousKeyRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const previousKey = previousKeyRef.current;
    previousKeyRef.current = statusKey;
    if (
      statusKey === previousKey ||
      !isFocused ||
      !deposit ||
      !label ||
      !isAnnouncedStatus(deposit)
    ) {
      return;
    }
    if (previousKey === undefined && !isOneTimeDepositNotice(deposit)) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(label);
  }, [deposit, isFocused, label, statusKey]);
};

interface DepositStatusSheetHostProps {
  venueId: PredictVenueId;
  deposit: PredictDepositOperation;
  isVisible: boolean;
  onHide: () => void;
  onShow: () => void;
  initialRefusal?: DepositRefusal;
  onBlocked: (refusal: DepositRefusal) => void;
  onRefusal: (refusal: DepositRefusal) => void;
  onClose: () => void;
}

/** Mounted only when the user taps an `awaiting_transfer` status line so Home
 * and Portfolio do not mount deposit flow hooks on every render. */
const DepositStatusSheetHost = ({
  venueId,
  deposit,
  isVisible,
  onHide,
  onShow,
  initialRefusal,
  onBlocked,
  onRefusal,
  onClose,
}: DepositStatusSheetHostProps): React.JSX.Element => {
  const fundingWallet = useSelector(selectEvmAddress) as PredictHex | undefined;
  const environmentResolution = useDepositEnvironment(venueId);
  const isEnvironmentReady = environmentResolution.status === 'ready';
  const environment = isEnvironmentReady
    ? environmentResolution.environment
    : undefined;
  const flow = useDepositFlow({
    venueId,
    environment,
    fundingWallet,
    addressPollIntervalMs: DEFAULT_DEPOSIT_ADDRESS_POLL_INTERVAL_MS,
  });
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelFailed, setCancelFailed] = useState(
    initialRefusal !== undefined,
  );
  const [refusal, setRefusal] = useState(initialRefusal);
  const hasSubmittedTransfer = flow.hasSubmittedTransfer(deposit);
  const canContinue =
    isEnvironmentReady || (Boolean(fundingWallet) && hasSubmittedTransfer);

  const continueDeposit = useCallback(
    (target: PredictDepositOperation) => {
      if (!isEnvironmentReady && !flow.hasSubmittedTransfer(target)) {
        return;
      }
      onHide();
      void (async () => {
        const refused = depositRefusalNotice(await flow.payOpenDeposit(target));
        if (refused?.unpaidDeposit) {
          setRefusal(refused.refusal);
          onBlocked(refused.refusal);
          setCancelFailed(true);
          onShow();
          return;
        }
        if (refused) {
          onRefusal(refused.refusal);
        }
        onClose();
      })();
    },
    [flow, isEnvironmentReady, onBlocked, onClose, onHide, onRefusal, onShow],
  );

  const cancelDeposit = useCallback(
    (target: PredictDepositOperation) => {
      setIsCancelling(true);
      setCancelFailed(false);
      void (async () => {
        const cancelled = await flow.cancelOpenDeposit(target);
        if (cancelled) {
          if (refusal) {
            onRefusal(refusal);
          }
          onClose();
        } else {
          setIsCancelling(false);
          setCancelFailed(true);
        }
      })();
    },
    [flow, onClose, onRefusal, refusal],
  );

  return (
    <DepositInProgressSheet
      deposit={deposit}
      hasSubmittedTransfer={hasSubmittedTransfer}
      environmentResolution={environmentResolution}
      canContinue={canContinue && !refusal}
      canCancel={Boolean(fundingWallet)}
      isVisible={isVisible}
      isCancelling={isCancelling}
      cancelFailed={cancelFailed}
      refusal={refusal}
      onContinue={continueDeposit}
      onCancel={cancelDeposit}
      onClose={onClose}
    />
  );
};

/**
 * Displays the active Kalshi deposit status line under the balance on Predict
 * Home and inside the Portfolio summary card. Tapping `awaiting_transfer`
 * opens `DepositInProgressSheet` with Continue and Cancel.
 */
export const DepositStatusLine = ({
  venueId,
  testID,
}: DepositStatusLineProps): React.JSX.Element | null => {
  const deposit = useDepositStatus(venueId);
  const [sheetOperationId, setSheetOperationId] = useState<string | null>(null);
  const [isSheetVisible, setIsSheetVisible] = useState(true);
  const [refusal, setRefusal] = useState<{
    venueId: PredictVenueId;
    operationId: string;
    reason: DepositRefusal;
  }>();
  const blocked = useRef<
    { operationId: string; refusal: DepositRefusal } | undefined
  >(undefined);
  const recordBlocked = useCallback(
    (reason: DepositRefusal) => {
      if (sheetOperationId) {
        blocked.current = { operationId: sheetOperationId, refusal: reason };
      }
    },
    [sheetOperationId],
  );
  const showRefusal = useCallback(
    (reason: DepositRefusal) => {
      blocked.current = undefined;
      if (sheetOperationId)
        setRefusal({ venueId, operationId: sheetOperationId, reason });
    },
    [sheetOperationId, venueId],
  );
  const staleRefusal =
    refusal &&
    (refusal.venueId !== venueId ||
      (deposit && deposit.operationId !== refusal.operationId));
  const refusalMessage =
    refusal && !staleRefusal
      ? depositRefusalMessage(refusal.reason)
      : undefined;
  useEffect(() => {
    if (staleRefusal) setRefusal(undefined);
  }, [staleRefusal]);
  useEffect(() => {
    if (refusalMessage) {
      AccessibilityInfo.announceForAccessibility(refusalMessage);
    }
  }, [refusalMessage]);

  const openSheet = useCallback(() => {
    if (deposit?.status === 'awaiting_transfer') {
      setRefusal(undefined);
      setIsSheetVisible(true);
      setSheetOperationId(deposit.operationId);
    }
  }, [deposit]);

  const hideSheet = useCallback(() => setIsSheetVisible(false), []);
  const showSheet = useCallback(() => setIsSheetVisible(true), []);
  const closeSheet = useCallback(() => {
    setSheetOperationId(null);
    setIsSheetVisible(true);
  }, []);

  const liveSheetDeposit =
    sheetOperationId !== null && deposit?.operationId === sheetOperationId
      ? deposit
      : null;

  const copy = deposit ? statusCopy(deposit) : null;
  const isInteractive = deposit?.status === 'awaiting_transfer';
  useDepositStatusAnnouncement(deposit, copy?.label);

  if (!copy && !liveSheetDeposit && !refusalMessage) {
    return null;
  }

  return (
    <>
      {copy ? (
        isInteractive ? (
          <TouchableOpacity
            onPress={openSheet}
            hitSlop={STATUS_LINE_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={copy.label}
            testID={testID}
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={1}
            >
              <Text variant={TextVariant.BodySm} color={copy.color}>
                {copy.label}
              </Text>
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Xs}
                color={IconColor.PrimaryDefault}
              />
            </Box>
          </TouchableOpacity>
        ) : copy.supportReference ? (
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            <Text
              variant={TextVariant.BodySm}
              color={copy.color}
              className="shrink"
              testID={testID}
            >
              {strings('predict_next.deposit.status.under_review_label')}{' '}
              <Text
                variant={TextVariant.BodySm}
                color={copy.color}
                style={styles.referenceText}
              >
                {copy.supportReference}
              </Text>
            </Text>
            <TouchableOpacity
              onPress={() => copySupportReference(copy.supportReference ?? '')}
              hitSlop={COPY_ICON_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={strings(
                'predict_next.deposit.status.copy_reference',
              )}
              testID={`${testID}-copy`}
            >
              <Icon
                name={IconName.Copy}
                size={IconSize.Xs}
                color={IconColor.WarningDefault}
              />
            </TouchableOpacity>
          </Box>
        ) : (
          <Text variant={TextVariant.BodySm} color={copy.color} testID={testID}>
            {copy.label}
          </Text>
        )
      ) : null}
      {refusalMessage ? (
        <Text
          accessibilityRole="alert"
          color={TextColor.ErrorDefault}
          variant={TextVariant.BodySm}
          testID={`${testID}-refusal`}
        >
          {refusalMessage}
        </Text>
      ) : null}
      {liveSheetDeposit ? (
        <DepositStatusSheetHost
          venueId={venueId}
          deposit={liveSheetDeposit}
          isVisible={isSheetVisible}
          onHide={hideSheet}
          onShow={showSheet}
          initialRefusal={
            blocked.current?.operationId === sheetOperationId
              ? blocked.current?.refusal
              : undefined
          }
          onBlocked={recordBlocked}
          onRefusal={showRefusal}
          onClose={closeSheet}
        />
      ) : null}
    </>
  );
};
