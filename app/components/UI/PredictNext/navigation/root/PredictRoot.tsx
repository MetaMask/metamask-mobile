import React from 'react';
import PredictNextStack from '../PredictNextStack';
import { PredictImplementationSwitch } from '../../implementation';
import { useReportResolvedVenueChange } from '../../analytics/useVenueEvents';
import LegacyPredictScreenStack from '../../../Predict/routes';

const PredictRoot = () => {
  // Legacy Predict has no visit, so a Venue the app picked on its own is
  // reported here; PredictNext reports it from inside its visit.
  useReportResolvedVenueChange('legacy');
  return (
    <PredictImplementationSwitch
      legacy={<LegacyPredictScreenStack />}
      next={<PredictNextStack />}
      resolving={null}
    />
  );
};

export default PredictRoot;
