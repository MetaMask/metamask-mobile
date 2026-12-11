import React from 'react';
import PerpsTPSLView from '../PerpsTPSLView/PerpsTPSLView';

/**
 * Renders the TP/SL editor for `Routes.PERPS.TPSL` as a bottom sheet. The
 * navigator registers the matching transparent-modal options (see
 * `getTpslOptions`), which drop the stack animation so the sheet draws its own
 * backdrop fade and slide.
 */
const PerpsTPSLRouter: React.FC = () => <PerpsTPSLView variant="sheet" />;

export default PerpsTPSLRouter;
