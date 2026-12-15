import Routes from '../../constants/navigation/Routes';
import type { SimpleWebviewParams } from '../../components/Views/Webview/Webview.types';

export function createWebviewNavDetails(
  params?: SimpleWebviewParams,
): readonly [
  typeof Routes.WEBVIEW.MAIN,
  Readonly<SimpleWebviewParams> | undefined,
] {
  return [Routes.WEBVIEW.MAIN, params];
}
