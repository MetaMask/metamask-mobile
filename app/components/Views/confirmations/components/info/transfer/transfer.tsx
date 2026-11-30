import { TransactionMeta } from '@metamask/transaction-controller';
import React, { useEffect } from 'react';
import { View } from 'react-native';

import { SimulationDetails } from '../../../../../UI/SimulationDetails/SimulationDetails';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';
import { useConfirmationMetricEvents } from '../../../hooks/metrics/useConfirmationMetricEvents';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { ConfirmationInfoComponentIDs } from '../../../constants/info-ids';
import useNavbar from '../../../hooks/ui/useNavbar';
import { useMaxValueRefresher } from '../../../hooks/useMaxValueRefresher';
import { useTokenAmount } from '../../../hooks/useTokenAmount';
import { useTransferAssetType } from '../../../hooks/useTransferAssetType';
import { useAutomaticTransactionPayToken } from '../../../hooks/pay/useAutomaticTransactionPayToken';
import { useTransactionPayIsTrueExactOutput } from '../../../hooks/pay/useTransactionPayData';
import { useTransactionPayHasSourceAmount } from '../../../hooks/pay/useTransactionPayHasSourceAmount';
import InfoSection from '../../UI/info-row/info-section';
import { BridgeFeeRow } from '../../rows/bridge-fee-row';
import { BridgeTimeRow } from '../../rows/bridge-time-row';
import { PayWithRow } from '../../rows/pay-with-row';
import { HeroRow, HeroRowSkeleton } from '../../rows/transactions/hero-row';
import {
  NetworkAndOriginRow,
  NetworkAndOriginRowSkeleton,
} from '../../rows/transactions/network-and-origin-row';
import FromToRow, {
  FromToRowSkeleton,
} from '../../rows/transactions/from-to-row';
import GasFeesDetailsRow, {
  GasFeesDetailsRowSkeleton,
} from '../../rows/transactions/gas-fee-details-row';
import AdvancedDetailsRow, {
  AdvancedDetailsRowSkeleton,
} from '../../rows/transactions/advanced-details-row';

const ExactOutputPayControls = ({ isUsingPay }: { isUsingPay: boolean }) => {
  useAutomaticTransactionPayToken();

  return (
    <>
      <PayWithRow />
      {isUsingPay ? (
        <InfoSection>
          <BridgeFeeRow />
          <BridgeTimeRow />
        </InfoSection>
      ) : null}
    </>
  );
};

const Transfer = () => {
  // Set navbar without title
  useNavbar('');
  const transactionMetadata = useTransactionMetadataRequest();
  const isTrueExactOutput = useTransactionPayIsTrueExactOutput();
  const isUsingPay = useTransactionPayHasSourceAmount();
  const { usdValue } = useTokenAmount();
  const { assetType } = useTransferAssetType();
  const { trackPageViewedEvent, setConfirmationMetric } =
    useConfirmationMetricEvents();
  useClearConfirmationOnBackSwipe();
  useMaxValueRefresher();
  useEffect(trackPageViewedEvent, [trackPageViewedEvent]);

  useEffect(() => {
    setConfirmationMetric({
      properties: {
        transaction_transfer_usd_value: usdValue,
        asset_type: assetType,
      },
    });
  }, [assetType, usdValue, setConfirmationMetric]);

  return (
    <View testID={ConfirmationInfoComponentIDs.TRANSFER}>
      <HeroRow layout="horizontal" />
      <FromToRow />
      {isTrueExactOutput ? (
        <ExactOutputPayControls isUsingPay={isUsingPay} />
      ) : null}
      <NetworkAndOriginRow />
      <SimulationDetails
        transaction={transactionMetadata as TransactionMeta}
        enableMetrics
      />
      {isTrueExactOutput && isUsingPay ? null : <GasFeesDetailsRow />}
      <AdvancedDetailsRow />
    </View>
  );
};

export function TransferInfoSkeleton() {
  // Set navbar without title for loading state
  useNavbar('');

  return (
    <View testID="transfer-info-skeleton">
      <HeroRowSkeleton layout="horizontal" />
      <FromToRowSkeleton />
      <NetworkAndOriginRowSkeleton />
      <GasFeesDetailsRowSkeleton />
      <AdvancedDetailsRowSkeleton />
    </View>
  );
}

export default Transfer;
