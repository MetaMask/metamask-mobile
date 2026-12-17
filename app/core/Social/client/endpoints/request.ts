export interface RequestOptions {
  signal?: AbortSignal;
  /** Absolute deadline in epoch milliseconds, shared across attempts. */
  deadline?: number;
}

/** Cancellation and the deadline always follow the method's domain arguments. */
export type Endpoint<TResult, TArgs extends unknown[] = []> = (
  ...args: [...TArgs, options?: RequestOptions]
) => Promise<TResult>;

/** Defaults to a bearer-authenticated GET with a JSON response. */
export type SocialRequest = <TResult>(
  operation: string,
  path: string,
  options?: RequestOptions & {
    method?: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'PATCH';
    body?: unknown;
    auth?: 'required' | 'optional' | 'none';
    response?: 'json' | 'void';
  },
) => Promise<TResult>;

type QueryValue = string | number | boolean | readonly string[] | undefined;

/** Repeated keys, not CSV: feed filters and unfollow targets are arrays. */
export function withQuery(
  path: string,
  query: Record<string, QueryValue>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, item);
      }
    } else if (value !== undefined) {
      params.append(key, String(value));
    }
  }
  const encoded = params.toString();
  return encoded ? `${path}?${encoded}` : path;
}
