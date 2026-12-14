import { useCallback, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import {
  useQueryClient,
  type QueryObserverResult,
} from '@tanstack/react-query';
import type {
  AuthenticatedUserStorageServiceGetNotificationPreferencesAction,
  NotificationPreferences as NotificationPreferencesType,
} from '@metamask/authenticated-user-storage';
import type { NotificationPreferencesUpdate } from '@metamask/notification-services-controller/notification-services';
import Engine from '../../../../../core/Engine';
import { updateNotificationPreferences } from '../../../../../actions/notification/helpers';
import Logger from '../../../../../util/Logger';
import { selectAiSocialAusCacheRefreshEnabled } from '../../../../../selectors/featureFlagController/socialLeaderboard';

const GET_ACTION =
  'AuthenticatedUserStorageService:getNotificationPreferences' as const;
// Tells the social API to re-read this user's preferences from AUS and refresh
// its cache so the change is honoured near-instantly (see @metamask/social-controllers).
const REFRESH_SOCIAL_CACHE_ACTION =
  'SocialService:refreshNotificationPreferencesCache' as const;

type NotificationPreferencesResult = Awaited<
  ReturnType<
    AuthenticatedUserStorageServiceGetNotificationPreferencesAction['handler']
  >
>;
type NotificationPreferencesQueryData =
  | NotificationPreferencesResult
  | undefined;
// make agenticCli required
type NotificationPreferences = Omit<NotificationPreferencesType, 'agenticCli'> &
  Required<Pick<NotificationPreferencesType, 'agenticCli'>>;
export type NotificationPreferenceSection = keyof NotificationPreferences;
export type NotificationPreferenceChannelKey =
  | 'pushNotificationsEnabled'
  | 'inAppNotificationsEnabled';
type NotificationPreferenceSectionUpdater<
  PreferenceType extends NotificationPreferenceSection,
> = (
  currentSectionPreferences: NotificationPreferences[PreferenceType],
) => NotificationPreferences[PreferenceType];
type NotificationPreferenceSectionUpdate<
  PreferenceType extends NotificationPreferenceSection,
> =
  | NotificationPreferences[PreferenceType]
  | NotificationPreferenceSectionUpdater<PreferenceType>;

export interface UseNotificationStoragePreferencesResult {
  preferences: NotificationPreferencesQueryData;
  hasNotificationPreferences: boolean;
  isLoading: boolean;
  isUpdatingPreferences: boolean;
  error: unknown;
  updatePreference: (
    type: NotificationPreferenceSection,
    key: NotificationPreferenceChannelKey,
    value: boolean,
  ) => Promise<void>;
  updateSectionChannel: (
    type: NotificationPreferenceSection,
    key: NotificationPreferenceChannelKey,
    value: boolean,
  ) => Promise<void>;
  updatePreferencesSection: <
    PreferenceType extends NotificationPreferenceSection,
  >(
    type: PreferenceType,
    sectionUpdate: NotificationPreferenceSectionUpdate<PreferenceType>,
  ) => Promise<void>;
  refetch: () => Promise<
    QueryObserverResult<NotificationPreferencesQueryData, Error>
  >;
}

const QUERY_KEY: [typeof GET_ACTION] = [GET_ACTION];

/**
 * Returns the fields of a section that changed, so an update never sends back
 * fields it didn't change. Arrays and objects count as changed when replaced.
 *
 * @param current - The section before the change.
 * @param next - The section after the change.
 * @returns The changed fields.
 */
const getChangedFields = <Section extends object>(
  current: Section | undefined,
  next: Section,
): Partial<Section> =>
  Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => current?.[key as keyof Section] !== value,
    ),
  ) as Partial<Section>;

const getRevertedFields = <Section extends object>(
  currentSection: Section,
  baselineSection: Partial<Section>,
  changedFields: Partial<Section>,
): Partial<Section> =>
  Object.fromEntries(
    Object.entries(changedFields).flatMap(([key, writtenValue]) =>
      key in baselineSection &&
      currentSection[key as keyof Section] === writtenValue
        ? [[key, baselineSection[key as keyof Section]]]
        : [],
    ),
  ) as Partial<Section>;

export const useNotificationStoragePreferences =
  (): UseNotificationStoragePreferencesResult => {
    const { data, isLoading, error, refetch } =
      useQuery<NotificationPreferencesResult>({
        queryKey: QUERY_KEY,
        refetchOnWindowFocus: false,
      });
    const isSocialCacheRefreshEnabled = useSelector(
      selectAiSocialAusCacheRefreshEnabled,
    );
    const queryClient = useQueryClient();
    const [pendingWrites, setPendingWrites] = useState(0);
    const pendingWritesRef = useRef(0);
    const writeSequenceRef = useRef(0);
    const cancelQueueRef = useRef<Promise<void>>(Promise.resolve());
    // What NotificationServicesController saved last, and whether any update
    // failed, since the last time no update was pending.
    const lastSavedPreferencesRef = useRef<NotificationPreferences | null>(
      null,
    );
    const lastSavedSequenceRef = useRef(0);
    const hadFailedWriteRef = useRef(false);
    const fieldBaselineRef = useRef(
      new Map<
        string,
        { baseline: unknown; latestSequence: number; savedSequence: number }
      >(),
    );
    const getCachedPreferences = useCallback(
      () =>
        queryClient.getQueryData<NotificationPreferencesQueryData>(QUERY_KEY),
      [queryClient],
    );

    const beginWrite = useCallback(() => {
      pendingWritesRef.current += 1;
      setPendingWrites(pendingWritesRef.current);
    }, []);

    // Once the last pending update settles, show what was saved. Doing it
    // earlier would hide changes still queued. If any update failed, re-read
    // instead: NotificationServicesController either saves an update or
    // leaves the preferences unchanged.
    const finishWrite = useCallback(() => {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      setPendingWrites(pendingWritesRef.current);
      if (pendingWritesRef.current > 0) {
        return;
      }
      if (lastSavedPreferencesRef.current) {
        queryClient.setQueryData<NotificationPreferencesQueryData>(
          QUERY_KEY,
          lastSavedPreferencesRef.current,
        );
      }
      if (hadFailedWriteRef.current) {
        queryClient
          .invalidateQueries({ queryKey: QUERY_KEY })
          .catch((refetchError: unknown) =>
            Logger.error(
              refetchError as Error,
              'Failed to refresh notification preferences',
            ),
          );
      }
      hadFailedWriteRef.current = false;
      lastSavedPreferencesRef.current = null;
      fieldBaselineRef.current.clear();
    }, [queryClient]);

    const updatePreferencesSection = useCallback(
      async <PreferenceType extends NotificationPreferenceSection>(
        type: PreferenceType,
        sectionUpdate: NotificationPreferenceSectionUpdate<PreferenceType>,
      ) => {
        beginWrite();
        const previousCancel = cancelQueueRef.current;
        let releaseCancel: () => void = () => undefined;
        cancelQueueRef.current = new Promise<void>((resolve) => {
          releaseCancel = resolve;
        });

        try {
          let changedFields: Partial<NotificationPreferences[PreferenceType]>;
          let sequence: number;

          try {
            // Cancel in-flight fetches before reading, snapshotting, and
            // updating the cache, and preserve invocation order across
            // overlapping calls suspended on cancelQueries.
            await queryClient
              .cancelQueries({ queryKey: QUERY_KEY })
              .catch((cancelError: unknown) =>
                Logger.error(cancelError as Error, 'Failed to cancel query'),
              );
            await previousCancel;

            const currentPreferences = getCachedPreferences() ?? data;
            if (!currentPreferences) {
              Logger.error(
                new Error(
                  `No notification preferences found when updating ${type} section, enable notifications first`,
                ),
              );
              return;
            }

            const currentSectionPreferences = currentPreferences[type];
            const nextSectionPreferences =
              typeof sectionUpdate === 'function'
                ? sectionUpdate(currentSectionPreferences)
                : sectionUpdate;
            changedFields = getChangedFields(
              currentSectionPreferences,
              nextSectionPreferences,
            );

            if (Object.keys(changedFields).length === 0) {
              return;
            }

            writeSequenceRef.current += 1;
            sequence = writeSequenceRef.current;
            for (const key of Object.keys(changedFields)) {
              const fieldKey = `${type}.${key}`;
              const existing = fieldBaselineRef.current.get(fieldKey);
              if (existing) {
                existing.latestSequence = sequence;
              } else {
                fieldBaselineRef.current.set(fieldKey, {
                  baseline:
                    currentSectionPreferences[
                      key as keyof typeof currentSectionPreferences
                    ],
                  latestSequence: sequence,
                  savedSequence: 0,
                });
              }
            }
            queryClient.setQueryData<NotificationPreferencesQueryData>(
              QUERY_KEY,
              (current) =>
                current
                  ? {
                      ...current,
                      [type]: { ...current[type], ...changedFields },
                    }
                  : current,
            );
          } finally {
            releaseCancel();
          }

          try {
            const saved = await updateNotificationPreferences({
              [type]: changedFields,
            });
            const savedSection = saved?.[type];
            if (savedSection) {
              for (const key of Object.keys(changedFields)) {
                const entry = fieldBaselineRef.current.get(`${type}.${key}`);
                if (entry && sequence > entry.savedSequence) {
                  entry.baseline =
                    savedSection[key as keyof typeof savedSection];
                  entry.savedSequence = sequence;
                }
              }
            }
            // Keep the result of the latest update, whatever order they settle
            // in.
            if (sequence > lastSavedSequenceRef.current) {
              lastSavedSequenceRef.current = sequence;
              lastSavedPreferencesRef.current = saved;
            }
            // Best-effort: nudge the Social API to refresh its cached copy so
            // the change is honoured immediately rather than after its cache
            // TTL. Gated behind the aiSocialAusCacheRefreshEnabled flag so it
            // only runs once the Social API cache-refresh endpoint is rolled out.
            // Fire-and-forget — the AUS write above is the source of truth and
            // has already succeeded, so a failure here must not roll back the
            // change or surface to the user, hence the swallowed catch.
            if (isSocialCacheRefreshEnabled) {
              Engine.controllerMessenger
                .call(REFRESH_SOCIAL_CACHE_ACTION)
                .catch((refreshError) => {
                  Logger.error(
                    refreshError as Error,
                    'Failed to refresh Social API notification preferences cache',
                  );
                });
            }
          } catch (err) {
            const baselineSection = Object.fromEntries(
              Object.keys(changedFields).flatMap((key) => {
                const entry = fieldBaselineRef.current.get(`${type}.${key}`);
                return entry && sequence >= entry.latestSequence
                  ? [[key, entry.baseline]]
                  : [];
              }),
            ) as Partial<NotificationPreferences[PreferenceType]>;
            if (Object.keys(baselineSection).length > 0) {
              queryClient.setQueryData<NotificationPreferencesQueryData>(
                QUERY_KEY,
                (current) => {
                  if (!current) {
                    return current;
                  }
                  const currentSection = current[type];
                  if (!currentSection) {
                    return current;
                  }
                  const revertedFields = getRevertedFields(
                    currentSection,
                    baselineSection,
                    changedFields,
                  );
                  if (Object.keys(revertedFields).length === 0) {
                    return current;
                  }
                  return {
                    ...current,
                    [type]: {
                      ...currentSection,
                      ...revertedFields,
                    },
                  };
                },
              );
            }
            Logger.error(
              err as Error,
              'Failed to persist notification preferences',
            );
            hadFailedWriteRef.current = true;
            throw err;
          }
        } finally {
          finishWrite();
        }
      },
      [
        beginWrite,
        data,
        finishWrite,
        getCachedPreferences,
        isSocialCacheRefreshEnabled,
        queryClient,
      ],
    );

    const updateSectionChannel = useCallback(
      async (
        type: NotificationPreferenceSection,
        key: NotificationPreferenceChannelKey,
        value: boolean,
      ) => {
        await updatePreferencesSection(type, (currentSectionPreferences) => {
          if (currentSectionPreferences[key] === value) {
            return currentSectionPreferences;
          }

          return {
            ...currentSectionPreferences,
            [key]: value,
          };
        });
      },
      [updatePreferencesSection],
    );

    const updatePreference = useCallback(
      async (
        type: NotificationPreferenceSection,
        key: NotificationPreferenceChannelKey,
        value: boolean,
      ) => {
        await updateSectionChannel(type, key, value);
      },
      [updateSectionChannel],
    );

    return {
      preferences: data,
      hasNotificationPreferences: data !== null && data !== undefined,
      isLoading,
      isUpdatingPreferences: pendingWrites > 0,
      error,
      updatePreference,
      updateSectionChannel,
      updatePreferencesSection,
      refetch,
    };
  };
