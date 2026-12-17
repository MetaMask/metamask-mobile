import {
  extractPushNotificationData,
  extractPushNotificationDeeplink,
} from './pushNotificationDeeplink';

describe('extractPushNotificationData', () => {
  it('returns flat RNFirebase data unchanged', () => {
    const data = {
      deeplink: 'https://link.metamask.io/rewards',
      notification_id: 'test-notification-id',
    };

    const result = extractPushNotificationData(data);

    expect(result).toStrictEqual(data);
  });

  it('extracts serialized Notifee data', () => {
    const notificationData = {
      deeplink: 'https://link.metamask.io/rewards',
      notification_id: 'test-notification-id',
    };

    const result = extractPushNotificationData({
      dataStr: JSON.stringify(notificationData),
    });

    expect(result).toStrictEqual(notificationData);
  });

  it('extracts Chase notification attribution from serialized Notifee data', () => {
    const notificationData = {
      notification_id: 'perps-chase-backgrounded-chase-1',
      notification_type: 'chase_backgrounded',
    };

    const result = extractPushNotificationData({
      dataStr: JSON.stringify(notificationData),
    });

    expect(result).toStrictEqual(notificationData);
  });

  it('returns the wrapper for malformed serialized data', () => {
    const data = { dataStr: '{not-json' };

    const result = extractPushNotificationData(data);

    expect(result).toStrictEqual(data);
  });
});

describe('extractPushNotificationDeeplink', () => {
  const validTxHash = `0x${'aB'.repeat(32)}`;
  const validAddress = `0x${'cD'.repeat(20)}`;
  const expectedWalletActivityUrl = `metamask://activity-details?chainId=${encodeURIComponent('eip155:137')}&txHash=${encodeURIComponent(validTxHash.toLowerCase())}&accountAddress=${encodeURIComponent(validAddress.toLowerCase())}`;

  it('extracts a flat RNFirebase deeplink', () => {
    const data = {
      deeplink: 'https://link.metamask.io/rewards',
      metadata: '{}',
    };

    const result = extractPushNotificationDeeplink(data);

    expect(result).toBe('https://link.metamask.io/rewards');
  });

  it('extracts a deeplink from serialized Notifee data', () => {
    const data = {
      dataStr: JSON.stringify({
        deeplink: 'https://link.metamask.io/rewards',
      }),
    };

    const result = extractPushNotificationDeeplink(data);

    expect(result).toBe('https://link.metamask.io/rewards');
  });

  it('returns undefined for malformed serialized data', () => {
    const data = { dataStr: '{not-json' };

    const result = extractPushNotificationDeeplink(data);

    expect(result).toBeUndefined();
  });

  it('builds a push-only activity-details deeplink for flat wallet_activity payloads', () => {
    const result = extractPushNotificationDeeplink({
      notification_type: 'wallet_activity',
      chain_id: '137',
      tx_hash: validTxHash,
      notified_address: validAddress,
    });

    expect(result).toBe(expectedWalletActivityUrl);
  });

  it('builds a push-only activity-details deeplink from serialized Notifee data', () => {
    const result = extractPushNotificationDeeplink({
      dataStr: JSON.stringify({
        notification_type: 'wallet_activity',
        chain_id: '137',
        tx_hash: validTxHash,
        notified_address: validAddress,
      }),
    });

    expect(result).toBe(expectedWalletActivityUrl);
  });

  it('prefers an explicit deeplink over wallet_activity fields when both exist', () => {
    const result = extractPushNotificationDeeplink({
      deeplink: 'https://link.metamask.io/rewards',
      notification_type: 'wallet_activity',
      chain_id: '1',
      tx_hash: validTxHash,
      notified_address: validAddress,
    });

    expect(result).toBe('https://link.metamask.io/rewards');
  });

  it.each([
    {
      name: 'notification_type is not wallet_activity',
      data: {
        notification_type: 'perps',
        chain_id: '1',
        tx_hash: validTxHash,
        notified_address: validAddress,
      },
    },
    {
      name: 'chain_id is zero',
      data: {
        notification_type: 'wallet_activity',
        chain_id: '0',
        tx_hash: validTxHash,
        notified_address: validAddress,
      },
    },
    {
      name: 'chain_id is hex',
      data: {
        notification_type: 'wallet_activity',
        chain_id: '0x1',
        tx_hash: validTxHash,
        notified_address: validAddress,
      },
    },
    {
      name: 'tx_hash is shorter than 66 characters',
      data: {
        notification_type: 'wallet_activity',
        chain_id: '1',
        tx_hash: '0x1234',
        notified_address: validAddress,
      },
    },
    {
      name: 'notified_address is missing',
      data: {
        notification_type: 'wallet_activity',
        chain_id: '1',
        tx_hash: validTxHash,
      },
    },
  ])('returns undefined when $name', ({ data }) => {
    const result = extractPushNotificationDeeplink(data);

    expect(result).toBeUndefined();
  });
});
