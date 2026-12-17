import { apiScope } from './collectiblesApiScope';

describe('apiScope', () => {
  it.each([
    [undefined, 'fixtures'],
    ['   ', 'fixtures'],
    [
      ' https://collectibles.test/api/ ',
      'https%3A%2F%2Fcollectibles.test%2Fapi',
    ],
    ['https://another.test', 'https%3A%2F%2Fanother.test'],
    ['invalid', 'invalid-api-url'],
  ])('namespaces cached reads for %j', (url, expected) => {
    const scope = apiScope(url);

    expect(scope).toBe(expected);
  });
});
