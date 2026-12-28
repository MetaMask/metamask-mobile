import { getExploreSportTitle } from './exploreSports';

it.each([
  ['football', 'Server football', 'Football'],
  ['cricket', 'Cricket', 'Cricket'],
])(
  'uses the localized title or server fallback for %s',
  (id, title, expected) => {
    expect(getExploreSportTitle({ id, title, feed: `${id}-games` })).toBe(
      expected,
    );
  },
);
