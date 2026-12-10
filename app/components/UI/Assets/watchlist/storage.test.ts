import Engine from '../../../../core/Engine';
import {
  EMPTY_BLOB,
  readFromTokenWatchList,
  writeToTokenWatchList,
  WATCHLIST_NOT_FOUND_RECHECK_MS,
  WATCHLIST_NOT_FOUND_STORAGE_PREFIX,
  type WatchlistBlob,
} from './storage';

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
  },
}));

const mockStore = new Map<string, string>();
jest.mock('../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStore.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStore.delete(key);
    }),
  },
}));

const mockGetSessionProfileId = jest.fn();
jest.mock(
  '../../../../util/notifications/utils/get-session-profile-id',
  () => ({
    getSessionProfileId: () => mockGetSessionProfileId(),
  }),
);

const PROFILE_ID = 'profile-1';
const NOT_FOUND_KEY = `${WATCHLIST_NOT_FOUND_STORAGE_PREFIX}${PROFILE_ID}`;

const mockCall = Engine.controllerMessenger.call as jest.Mock;
const GET_ACTION = 'AuthenticatedUserStorageService:getAssetsWatchlist';
const SET_ACTION = 'AuthenticatedUserStorageService:setAssetsWatchlist';
const CLIENT_TYPE = 'mobile';

describe('watchlist storage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStore.clear();
    mockCall.mockResolvedValue(undefined);
    mockGetSessionProfileId.mockResolvedValue(PROFILE_ID);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('EMPTY_BLOB', () => {
    it('exposes a valid empty blob with version 1 and no assets', () => {
      expect(EMPTY_BLOB).toStrictEqual({ assets: [], version: 1 });
    });
  });

  describe('readFromTokenWatchList', () => {
    it('reads via the assets-watchlist SDK action', async () => {
      mockCall.mockResolvedValue(null);

      await readFromTokenWatchList();

      expect(mockCall).toHaveBeenCalledWith(GET_ACTION);
    });

    it('returns EMPTY_BLOB when SDK returns null', async () => {
      mockCall.mockResolvedValue(null);

      const result = await readFromTokenWatchList();

      expect(result).toStrictEqual(EMPTY_BLOB);
    });

    it('returns EMPTY_BLOB when SDK returns undefined', async () => {
      mockCall.mockResolvedValue(undefined);

      const result = await readFromTokenWatchList();

      expect(result).toStrictEqual(EMPTY_BLOB);
    });

    it('parses a fully populated valid blob from SDK', async () => {
      const blob: WatchlistBlob = {
        assets: ['eip155:1/erc20:0xabc', 'eip155:1/erc20:0xdef'],
        version: 1,
      };
      mockCall.mockResolvedValue(blob);

      const result = await readFromTokenWatchList();

      expect(result).toStrictEqual(blob);
    });

    it.each([
      {
        case: 'schema defaults for missing fields',
        value: {},
        expected: EMPTY_BLOB,
      },
      {
        case: 'the default version when only assets is provided',
        value: { assets: ['eip155:1/erc20:0xabc'] },
        expected: { assets: ['eip155:1/erc20:0xabc'], version: 1 },
      },
    ])('applies $case', async ({ value, expected }) => {
      mockCall.mockResolvedValue(value);

      const result = await readFromTokenWatchList();

      expect(result).toStrictEqual(expected);
    });

    it.each([
      {
        case: 'the blob has the wrong asset type',
        value: { assets: [123], version: 1 },
      },
      {
        case: 'the blob has a non-literal version',
        value: { assets: [], version: 2 },
      },
      {
        case: 'the SDK value is not an object',
        value: 'not-an-object',
      },
    ])('throws when $case', async ({ value }) => {
      mockCall.mockResolvedValue(value);

      await expect(readFromTokenWatchList()).rejects.toThrow();
    });
  });

  describe('writeToTokenWatchList', () => {
    it('writes a validated blob via the assets-watchlist SDK action', async () => {
      const blob: WatchlistBlob = {
        assets: ['eip155:1/erc20:0xabc'],
        version: 1,
      };

      await writeToTokenWatchList(blob);

      expect(mockCall).toHaveBeenCalledWith(SET_ACTION, blob, CLIENT_TYPE);
    });

    it('writes EMPTY_BLOB correctly', async () => {
      await writeToTokenWatchList(EMPTY_BLOB);

      expect(mockCall).toHaveBeenCalledWith(
        SET_ACTION,
        EMPTY_BLOB,
        CLIENT_TYPE,
      );
    });

    it.each([
      {
        case: 'the blob has the wrong asset type',
        invalid: { assets: [123], version: 1 },
      },
      {
        case: 'the blob has a non-literal version',
        invalid: { assets: [], version: 2 },
      },
      {
        case: 'assets is not an array',
        invalid: { assets: 'not-an-array', version: 1 },
      },
    ])('rejects and does not write when $case', async ({ invalid }) => {
      await expect(
        writeToTokenWatchList(invalid as unknown as WatchlistBlob),
      ).rejects.toThrow();
      expect(mockCall).not.toHaveBeenCalled();
    });
  });

  describe('404 (no watchlist) device cache', () => {
    it('asks user storage only once when the user has no watchlist', async () => {
      mockCall.mockResolvedValue(null);

      const first = await readFromTokenWatchList();
      const second = await readFromTokenWatchList();

      expect(first).toStrictEqual(EMPTY_BLOB);
      expect(second).toStrictEqual(EMPTY_BLOB);
      expect(mockCall).toHaveBeenCalledTimes(1);
      expect(mockStore.has(NOT_FOUND_KEY)).toBe(true);
    });

    it('asks again once the re-check interval has passed', async () => {
      jest.useFakeTimers({ now: 1_000_000 });
      mockCall.mockResolvedValue(null);
      await readFromTokenWatchList();

      jest.setSystemTime(1_000_000 + WATCHLIST_NOT_FOUND_RECHECK_MS + 1);
      const blob = { assets: ['eip155:1/erc20:0xabc'], version: 1 };
      mockCall.mockResolvedValue(blob);
      const result = await readFromTokenWatchList();

      expect(mockCall).toHaveBeenCalledTimes(2);
      expect(result).toStrictEqual(blob);
      expect(mockStore.has(NOT_FOUND_KEY)).toBe(false);
    });

    it('asks user storage when bypassNotFoundCache is set', async () => {
      mockCall.mockResolvedValue(null);
      await readFromTokenWatchList();

      await readFromTokenWatchList({ bypassNotFoundCache: true });

      expect(mockCall).toHaveBeenCalledTimes(2);
    });

    it('does not record the marker on a bypassNotFoundCache read', async () => {
      mockCall.mockResolvedValue(null);

      await readFromTokenWatchList({ bypassNotFoundCache: true });

      expect(mockStore.has(NOT_FOUND_KEY)).toBe(false);
    });

    it('clears the marker after a successful write', async () => {
      mockCall.mockResolvedValue(null);
      await readFromTokenWatchList();

      mockCall.mockResolvedValue(undefined);
      await writeToTokenWatchList({
        assets: ['eip155:1/erc20:0xabc'],
        version: 1,
      });

      expect(mockStore.has(NOT_FOUND_KEY)).toBe(false);
    });

    it('does not record the marker when a write lands during an in-flight 404 read', async () => {
      let resolveGet: (value: null) => void = () => undefined;
      mockCall.mockImplementation(async (action: string) =>
        action === GET_ACTION
          ? new Promise<null>((resolve) => {
              resolveGet = resolve;
            })
          : undefined,
      );

      const staleRead = readFromTokenWatchList();
      // Let the read reach its GET before the write lands.
      await new Promise((resolve) => setImmediate(resolve));
      await writeToTokenWatchList({
        assets: ['eip155:1/erc20:0xabc'],
        version: 1,
      });
      resolveGet(null);
      await staleRead;

      expect(mockStore.has(NOT_FOUND_KEY)).toBe(false);
    });

    it('does not cache when there is no session profile', async () => {
      mockGetSessionProfileId.mockResolvedValue(undefined);
      mockCall.mockResolvedValue(null);

      await readFromTokenWatchList();
      await readFromTokenWatchList();

      expect(mockCall).toHaveBeenCalledTimes(2);
      expect(mockStore.size).toBe(0);
    });

    it('keeps the marker per profile', async () => {
      mockCall.mockResolvedValue(null);
      await readFromTokenWatchList();

      mockGetSessionProfileId.mockResolvedValue('profile-2');
      await readFromTokenWatchList();

      expect(mockCall).toHaveBeenCalledTimes(2);
    });
  });

  describe('read + write interaction', () => {
    it('writes then reads using the expected SDK actions', async () => {
      const blob: WatchlistBlob = {
        assets: ['eip155:1/erc20:0xabc', 'eip155:137/erc20:0xdef'],
        version: 1,
      };

      mockCall.mockResolvedValueOnce(undefined).mockResolvedValueOnce(blob);
      await writeToTokenWatchList(blob);
      const result = await readFromTokenWatchList();

      expect(mockCall).toHaveBeenNthCalledWith(
        1,
        SET_ACTION,
        blob,
        CLIENT_TYPE,
      );
      expect(mockCall).toHaveBeenNthCalledWith(2, GET_ACTION);
      expect(result).toStrictEqual(blob);
    });
  });
});
