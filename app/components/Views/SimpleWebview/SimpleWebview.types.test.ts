import Routes from '../../../constants/navigation/Routes';
import createWebviewNavDetails from './SimpleWebview.types';
import { expectedWebviewNavigation } from '../../../util/test/expectedWebviewNavigation';

describe('Webview navigation contract', () => {
  it.each([
    ['explicit params', { url: 'https://example.com/help', title: 'Help' }],
    ['omitted params', undefined],
  ])('preserves the nested route with %s', (_label, params) => {
    const expected = [
      Routes.WEBVIEW.MAIN,
      { screen: Routes.WEBVIEW.SIMPLE, params },
    ];

    const navigation = createWebviewNavDetails(params);
    const expectation = expectedWebviewNavigation(params);

    expect(navigation).toStrictEqual(expected);
    expect(expectation).toStrictEqual(expected);
  });
});
