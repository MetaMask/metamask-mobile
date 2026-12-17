import type {
  ServerNotificationMessage,
  WebSocketConnectionInfo,
  WebSocketSubscription,
} from '@metamask/core-backend';
import {
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  type SocialScope,
} from '../session';
import {
  isFeedEvent,
  normalizeFeedEvent,
  type SocialFeedEvent,
  type SocialPositionEvent,
} from './normalizeFeedEvent';

const channels = {
  all: 'social.v1.feed.all',
  trending: 'social.v1.feed.trending',
} as const;

export type SocialFeedRealtimeScope = keyof typeof channels;
export type SocialRealtimeLeaseStatus = 'live' | 'unavailable';
export type SocialFeedEventListener = (
  event: SocialFeedEvent,
  scope: SocialFeedRealtimeScope,
) => void;

export interface SocialRealtimeCallbacks {
  onEvent?: SocialFeedEventListener;
  onPosition?: (event: SocialPositionEvent) => void;
  onStatus?: (status: SocialRealtimeLeaseStatus) => void;
  onReconnect?: () => void;
}

interface Lease extends SocialRealtimeCallbacks {
  scope: SocialFeedRealtimeScope;
  status?: SocialRealtimeLeaseStatus;
}

const leases = new Set<Lease>();
const pendingCleanup = new Map<string, WebSocketSubscription>();
let current: WebSocketSubscription | undefined;
let stopListening: (() => void) | undefined;
let connection = 0;
let queue = Promise.resolve();
let scheduled: SocialScope | undefined;

function reportStatus(readers: Lease[]): void {
  readers.forEach((lease) => {
    if (!leases.has(lease)) {
      return;
    }
    const status = current?.channels.includes(channels[lease.scope])
      ? 'live'
      : 'unavailable';
    const previous = lease.status;
    if (previous !== status) {
      lease.status = status;
      try {
        lease.onStatus?.(status);
        if (previous === 'unavailable' && status === 'live') {
          lease.onReconnect?.();
        }
      } catch {
        // One reader must not reject the shared queue or prevent cleanup.
      }
    }
  });
}

function deliver({ channel, data }: ServerNotificationMessage): void {
  if (!current?.channels.includes(channel) || !isSocialReady()) {
    return;
  }
  const entries = Array.isArray(data) ? data : [data];
  for (const entry of entries) {
    const event = normalizeFeedEvent(entry);
    if (!event) {
      continue;
    }
    leases.forEach((lease) => {
      if (channel !== channels[lease.scope]) {
        return;
      }
      try {
        lease.onPosition?.(event);
        if (lease.onEvent && isFeedEvent(event)) {
          lease.onEvent(event, lease.scope);
        }
      } catch {
        // Still deliver this batch to other readers. Never log payloads.
      }
    });
  }
}

const stateChanged = 'BackendWebSocketService:connectionStateChanged';

function onConnection({ state }: WebSocketConnectionInfo): void {
  if (state === 'disconnected') {
    connection++;
    // The transport discards all server subscription IDs on disconnect.
    current = undefined;
    pendingCleanup.clear();
    reportStatus([...leases]);
  } else if (
    state === 'connected' &&
    [...leases].some((lease) => lease.status === 'unavailable')
  ) {
    scheduleSync();
  }
}

async function close(subscription: WebSocketSubscription): Promise<void> {
  const version = connection;
  const { subscriptionId } = subscription;
  try {
    const result = await subscription.unsubscribe();
    if (!result?.failed.length) {
      pendingCleanup.delete(subscriptionId);
      return;
    }
  } catch {
    // Retry on the next scope change. Never disconnect the shared transport.
  }
  if (version === connection) {
    pendingCleanup.set(subscriptionId, subscription);
  }
}

async function sync(viewer: SocialScope): Promise<void> {
  for (const subscription of [...pendingCleanup.values()]) {
    await close(subscription);
  }
  if (viewer !== getSocialScope()) {
    return;
  }
  if (!leases.size) {
    stopListening?.();
    stopListening = undefined;
    if (current) {
      const previous = current;
      current = undefined;
      await close(previous);
    }
    return;
  }

  const version = connection;
  const active = (): boolean =>
    version === connection &&
    viewer === getSocialScope() &&
    isSocialReady() &&
    leases.size > 0;
  // Engine imports Social consumers during startup; resolve the transport lazily.
  const { default: Engine } = await import('#app/core/Engine');
  if (!active()) {
    return;
  }
  const { controllerMessenger, context } = Engine;
  if (!stopListening) {
    const listener = (info: WebSocketConnectionInfo): void => {
      if (viewer === getSocialScope()) {
        onConnection(info);
      }
    };
    controllerMessenger.subscribe(stateChanged, listener);
    stopListening = (): void =>
      controllerMessenger.unsubscribe(stateChanged, listener);
  }
  const requested = [
    ...new Set([...leases].map(({ scope }) => channels[scope])),
  ];
  const previous = current;
  if (
    previous &&
    previous.channels.length === requested.length &&
    requested.every((channel) => previous.channels.includes(channel))
  ) {
    return;
  }

  const socket = context.BackendWebSocketService;
  await socket.connect();
  if (!active()) {
    return;
  }
  const subscription = await socket.subscribe({
    channels: requested,
    channelType: 'social.v1',
    callback: (notification) => {
      if (current === subscription && active()) {
        deliver(notification);
      }
    },
  });
  // Don't sacrifice a working lease if a partial acknowledgement omitted it.
  if (
    !active() ||
    (previous &&
      previous.subscriptionId !== subscription.subscriptionId &&
      requested.some(
        (channel) =>
          previous.channels.includes(channel) &&
          !subscription.channels.includes(channel),
      ))
  ) {
    await close(subscription);
    return;
  }
  current = subscription;
  pendingCleanup.delete(subscription.subscriptionId);
  // A repeated subscribe can reuse the ID; its old handle would close the new one.
  if (previous && previous.subscriptionId !== subscription.subscriptionId) {
    await close(previous);
  }
}

function scheduleSync(): void {
  // Read the current union inside the queue, so adjacent acquire/release calls
  // never tear down a subscription another screen still needs.
  const viewer = getSocialScope();
  if (scheduled === viewer) {
    return;
  }
  scheduled = viewer;
  queue = queue.then(async () => {
    if (scheduled !== viewer) {
      return;
    }
    scheduled = undefined;
    const readers = [...leases];
    try {
      await sync(viewer);
    } catch {
      // Failed replacements leave the previous subscription usable.
    }
    reportStatus(readers);
  });
}

onSocialSessionReset(() => {
  leases.clear();
  scheduled = undefined;
  connection++;
  stopListening?.();
  stopListening = undefined;
  const previous = current;
  current = undefined;
  if (previous) {
    queue = queue.then(async () => close(previous));
  }
});

export function acquireSocialRealtime(
  scope: SocialFeedRealtimeScope,
  callbacks: SocialRealtimeCallbacks,
): () => void {
  if (!isSocialReady()) {
    callbacks.onStatus?.('unavailable');
    return () => undefined;
  }
  const lease: Lease = { scope, ...callbacks };
  leases.add(lease);
  scheduleSync();
  return () => {
    if (leases.delete(lease)) {
      scheduleSync();
    }
  };
}
