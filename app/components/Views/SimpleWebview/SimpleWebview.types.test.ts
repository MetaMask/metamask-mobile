import createWebviewNavDetails from './SimpleWebview.types';
import { expectedWebviewNavigation } from '../../../util/test/expectedWebviewNavigation';

describe('Webview navigation contract', () => {
  const cases = [
    ['explicit params', { url: 'https://example.com/help', title: 'Help' }],
    ['omitted params', undefined],
  ] as const;

  it.each(cases)(
    'production helper returns the flat route with %s',
    (_label, params) => {
      const expected = ['Webview', params];

      const navigation = createWebviewNavDetails(params);

      expect(navigation).toStrictEqual(expected);
    },
  );

  it.each(cases)(
    'test builder returns the flat route with %s',
    (_label, params) => {
      const expected = ['Webview', params];

      const navigation = expectedWebviewNavigation(params);

      expect(navigation).toStrictEqual(expected);
    },
  );
});
