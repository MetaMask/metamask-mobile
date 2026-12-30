/**
 * Collects source of funds and monthly volume for MiCA SOURCE_OF_INCOME form.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import type {
  TransakAdditionalRequirement,
  TransakBuyQuote,
} from '@metamask/ramps-controller';
import { useTransakController } from '../../hooks/useTransakController';
import { useMicaFormRetry } from '../../hooks/useMicaFormRetry';
import { useMicaSubmit } from '../../hooks/useMicaSubmit';
import OptionSelectField from './components/OptionSelectField';
import { KYC_STEP } from '../../utils/kycProgress';
import MicaKycFormLayout from './MicaKycFormLayout';
import { setSourceOfIncomeData } from '../../utils/micaFormSessionCache';

type SourceOfIncomeMetadata = NonNullable<
  TransakAdditionalRequirement['metadata']
>;

export interface SourceOfIncomeParams {
  quote: TransakBuyQuote;
  quoteId: string;
  metadata: SourceOfIncomeMetadata;
  headlessSessionId?: string;
  amount?: number;
}

/**
 * Submitted value for the open-ended top bucket (50K+). This is NOT the
 * "upper bound + 1" convention the previous top bucket used ('10001'): it was
 * explicitly specified as 50.1K, so it is submitted as '50100'.
 */
const MONTHLY_VOLUME_TOP_BUCKET_VALUE = '50100';

// Each bounded bucket submits its upper bound as a string.
const MONTHLY_VOLUME_RANGES: { labelKey: string; value: string }[] = [
  {
    labelKey: 'deposit.source_of_income.monthly_volume_0_1000',
    value: '1000',
  },
  {
    labelKey: 'deposit.source_of_income.monthly_volume_1000_5000',
    value: '5000',
  },
  {
    labelKey: 'deposit.source_of_income.monthly_volume_5000_10000',
    value: '10000',
  },
  {
    labelKey: 'deposit.source_of_income.monthly_volume_10000_25000',
    value: '25000',
  },
  {
    labelKey: 'deposit.source_of_income.monthly_volume_25000_50000',
    value: '50000',
  },
  {
    labelKey: 'deposit.source_of_income.monthly_volume_over_50000',
    value: MONTHLY_VOLUME_TOP_BUCKET_VALUE,
  },
];

const SourceOfIncome = (): React.JSX.Element => {
  const { quote, quoteId, metadata, headlessSessionId, amount } =
    useParams<SourceOfIncomeParams>();
  const {
    submitSourceOfIncome: submitSourceOfIncomeController,
    getKycRequirement,
    getAdditionalRequirements,
  } = useTransakController();
  const { loading, error, setError, submit } = useMicaSubmit({
    screenLocation: 'SourceOfIncome Screen',
    quote,
    quoteId,
    headlessSessionId,
    amount,
    getKycRequirement,
    getAdditionalRequirements,
    submitError: strings('deposit.mica.sourceOfIncomeSubmitError'),
    logContext: 'SourceOfIncome',
  });

  const [monthlyVolumeRange, setMonthlyVolumeRange] = useState('');
  const [sourceOfFundsType, setSourceOfFundsType] = useState('');

  const monthlyVolumeOptions = useMemo(
    () =>
      MONTHLY_VOLUME_RANGES.map(({ labelKey, value }) => ({
        name: strings(labelKey),
        value,
      })),
    [],
  );

  const sourceOfFundsOptions: { name: string; value: string }[] =
    metadata.sourceOfFundsTypeOptions ?? [];
  const hasFieldsMissing = !sourceOfFundsOptions.length;

  const { retrying, retry } = useMicaFormRetry({
    formType: 'SOURCE_OF_INCOME',
    quote,
    quoteId,
    headlessSessionId,
    getAdditionalRequirements,
    setError,
    fallbackError: strings('deposit.source_of_income.fetch_error'),
    logContext: 'SourceOfIncome',
  });

  const handleSubmit = useCallback(async () => {
    setError(null);

    if (!monthlyVolumeRange) {
      setError(strings('deposit.mica.monthlyVolumeRequired'));
      return;
    }
    if (!sourceOfFundsType) {
      setError(strings('deposit.mica.sourceOfFundsRequired'));
      return;
    }

    setSourceOfIncomeData(quoteId, {
      monthlyVolumeRange,
      sourceOfFundsType,
    });

    await submit(async () =>
      submitSourceOfIncomeController(monthlyVolumeRange, sourceOfFundsType),
    );
  }, [
    monthlyVolumeRange,
    sourceOfFundsType,
    setError,
    submit,
    submitSourceOfIncomeController,
    quoteId,
  ]);

  const isFormValid = monthlyVolumeRange && sourceOfFundsType;

  return (
    <MicaKycFormLayout
      headerTitle={strings('deposit.source_of_income.header_title')}
      title={strings('deposit.source_of_income.title')}
      subtitle={strings('deposit.source_of_income.subtitle')}
      step={KYC_STEP.SOURCE_OF_INCOME}
      error={error}
      missingFields={
        hasFieldsMissing
          ? {
              title: strings('deposit.source_of_income.fields_missing_title'),
              description: strings(
                'deposit.source_of_income.source_of_funds_missing_description',
              ),
              retryLabel: strings('deposit.mica.retry_button'),
              retrying,
              onRetry: retry,
            }
          : undefined
      }
      loading={loading}
      isSubmitDisabled={!isFormValid}
      onSubmit={handleSubmit}
    >
      <OptionSelectField
        label={strings('deposit.source_of_income.monthly_volume_label')}
        placeholder={strings(
          'deposit.source_of_income.monthly_volume_placeholder',
        )}
        options={monthlyVolumeOptions}
        selectedValue={monthlyVolumeRange}
        onValueChange={setMonthlyVolumeRange}
        testID="source-of-income-monthly-volume-select"
      />

      <OptionSelectField
        label={strings('deposit.source_of_income.source_of_funds_label')}
        placeholder={strings(
          'deposit.source_of_income.source_of_funds_placeholder',
        )}
        options={sourceOfFundsOptions}
        selectedValue={sourceOfFundsType}
        onValueChange={setSourceOfFundsType}
        testID="source-of-income-source-of-funds-select"
      />
    </MicaKycFormLayout>
  );
};

export default SourceOfIncome;
