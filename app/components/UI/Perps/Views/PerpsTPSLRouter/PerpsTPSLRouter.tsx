import React from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import type { PerpsNavigationParamList } from '../../types/navigation';
import PerpsTPSLView from '../PerpsTPSLView/PerpsTPSLView';

/**
 * Chooses the TP/SL presentation for `Routes.PERPS.TPSL`.
 *
 * Callers pass `useBottomSheet` to get the sheet. It cannot be resolved here:
 * the navigator needs it before this mounts, to drop the stack animation that
 * would otherwise slide the sheet's backdrop in.
 *
 * The Lite order sheet omits it: converting TP/SL there would stack a sheet on
 * a sheet, so it keeps the full-screen variant. Pro's order form is an inline
 * panel rather than a sheet, so it has no such conflict and passes the param.
 */
const PerpsTPSLRouter: React.FC = () => {
  const route = useRoute<RouteProp<PerpsNavigationParamList, 'PerpsTPSL'>>();

  return (
    <PerpsTPSLView
      variant={route.params?.useBottomSheet ? 'sheet' : 'screen'}
    />
  );
};

export default PerpsTPSLRouter;
