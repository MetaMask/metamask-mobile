import React from 'react';
import PredictNextStack from '../PredictNextStack';
import { PredictImplementationSwitch } from '../../implementation';
import { useReportResolvedVenueChange } from '../../analytics/useVenueEvents';
import LegacyPredictScreenStack from '../../../Predict/routes';

const PredictRoot = () => {
  // Both implementations' visits report a Venue the app picked on its own.
  useReportResolvedVenueChange();
  return (
    <PredictImplementationSwitch
      legacy={<LegacyPredictScreenStack />}
      next={<PredictNextStack />}
      resolving={null}
    />
  );
};

export default PredictRoot;
