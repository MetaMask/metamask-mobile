/** Cache ownership survives a lock/unlock for the same viewer. */
export interface Viewer {
  readonly generation: number;
  readonly profileId: string | null;
}

/** Readiness gates protected work without changing cache ownership. */
export interface SocialScope extends Viewer {
  readonly ready: boolean;
}

/** Checks a request's viewer against the live session before accessing its cache. */
export function canAccessViewer(
  viewer: Viewer,
  scope: SocialScope,
  anonymous = false,
): boolean {
  return (
    (anonymous || scope.ready) &&
    viewer.generation === scope.generation &&
    viewer.profileId === scope.profileId
  );
}
