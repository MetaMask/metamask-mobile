import { createWebviewNavDetails } from '../../../util/navigation/webviewNavigation';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { SimpleWebviewParams } from '../Webview/Webview.types';

// Re-export for backwards compatibility
export type { SimpleWebviewParams };

export default createWebviewNavDetails;
