import type { QueryKey } from '@metamask/base-data-service';
import { SOCIAL_DATA_SERVICE_NAME } from '#app/constants/data-services';
import type { ReadMethod } from '../serviceCachePolicy';
import type { Viewer } from '../session/viewer';

/** The UI bridge calls the action with precisely the remaining key elements. */
export function readQueryKey(
  method: ReadMethod,
  { generation, profileId }: Viewer,
  ...args: object[]
): QueryKey {
  return [
    `${SOCIAL_DATA_SERVICE_NAME}:${method}`,
    { generation, profileId },
    ...args,
  ] as QueryKey;
}
