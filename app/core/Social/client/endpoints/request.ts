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
