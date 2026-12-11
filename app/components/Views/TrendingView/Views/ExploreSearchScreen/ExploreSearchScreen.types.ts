import type { SearchEntryPoint } from '../../search/analytics';

export type ExploreSearchQuerySource = 'clipboard';

export interface ExploreSearchRouteParams {
  /** Prefills the search input (e.g. from a deeplink). */
  initialQuery?: string;
  /** Identifies prefilled clipboard queries so analytics can redact them. */
  initialQuerySource?: ExploreSearchQuerySource;
  /** Attributes Search opens initiated outside its in-app tap handlers. */
  entryPoint?: SearchEntryPoint;
  /** Header search field bounds used for the home-to-search handoff. */
  searchOrigin?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  /** Keeps the homepage Paste pill visible during the initial handoff. */
  pastePillVisible?: boolean;
  /** TMCU-1969 prototype: the field sits above the keyboard, not in a header. */
  composerAtBottom?: boolean;
}

export const getTrimmedInitialQuery = (initialQuery: unknown): string =>
  typeof initialQuery === 'string' ? initialQuery.trim() : '';

export const getSearchQueryFromRouteParams = (
  routeParams?: ExploreSearchRouteParams,
): string | undefined => {
  if (
    routeParams?.initialQuery === undefined &&
    routeParams?.entryPoint !== 'deeplink'
  ) {
    return undefined;
  }

  return getTrimmedInitialQuery(routeParams.initialQuery);
};
