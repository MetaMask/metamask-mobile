import type { PersistedQueryMeta } from './queryCachePersistence';

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: PersistedQueryMeta;
  }
}
