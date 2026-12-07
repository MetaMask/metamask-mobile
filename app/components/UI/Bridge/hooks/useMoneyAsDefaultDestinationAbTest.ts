import { useABTest } from '../../../../hooks/useABTest';
import {
  MONEY_AS_DEFAULT_DESTINATION_AB_KEY,
  MONEY_AS_DEFAULT_DESTINATION_EXPOSURE_METADATA,
  MONEY_AS_DEFAULT_DESTINATION_VARIANTS,
} from '../utils/moneyAsDefaultDestinationAbTestConfig';

/**
 * Resolves the Money-as-default-destination experiment.
 *
 * `useABTest` emits Experiment Viewed once per session per assignment.
 */
export const useMoneyAsDefaultDestinationAbTest = () => {
  const { variant, variantName, isActive } = useABTest(
    MONEY_AS_DEFAULT_DESTINATION_AB_KEY,
    MONEY_AS_DEFAULT_DESTINATION_VARIANTS,
    MONEY_AS_DEFAULT_DESTINATION_EXPOSURE_METADATA,
  );

  return {
    // useMoneyAsDefaultDest: true, //variant.useMoneyAsDefaultDest,
    useMoneyAsDefaultDest: variant.useMoneyAsDefaultDest,
    variantName,
    isActive,
  };
};
