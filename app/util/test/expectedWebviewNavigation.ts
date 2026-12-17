import Routes from '../../constants/navigation/Routes';
import type { SimpleWebviewParams } from '../../components/Views/Webview/Webview.types';

export function expectedWebviewNavigation(
  params?: SimpleWebviewParams,
): readonly [
  typeof Routes.WEBVIEW.MAIN,
  {
    screen: typeof Routes.WEBVIEW.SIMPLE;
    params: SimpleWebviewParams | undefined;
  },
] {
  return [
    Routes.WEBVIEW.MAIN,
    { screen: Routes.WEBVIEW.SIMPLE, params },
  ] as const;
}
