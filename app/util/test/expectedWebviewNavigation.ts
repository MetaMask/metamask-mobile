import Routes from '../../constants/navigation/Routes';
import type { SimpleWebviewParams } from '../../components/Views/Webview/Webview.types';

export function expectedWebviewNavigation(
  params?: SimpleWebviewParams,
): readonly [typeof Routes.WEBVIEW.MAIN, SimpleWebviewParams | undefined] {
  return [Routes.WEBVIEW.MAIN, params];
}
