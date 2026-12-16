import StorageWrapper from '../../../../../store/storage-wrapper';
import {
  getVbaVendorTermsAcceptance,
  hasAcceptedVbaVendorTerms,
  hasAcceptedVbaVendorTermsSync,
  saveVbaVendorTermsAcceptance,
} from './vbaVendorTermsStorage';

jest.mock('../../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    getItemSync: jest.fn(),
    setItem: jest.fn(),
  },
}));

const mockStorage = jest.mocked(StorageWrapper);

describe('VBA vendor terms storage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorage.getItem.mockResolvedValue(null);
    mockStorage.setItem.mockResolvedValue(undefined);
  });

  it('stores accepted disclaimer ids under a normalized wallet key', async () => {
    await saveVbaVendorTermsAcceptance('0xAbC', ['privacy', 'terms']);

    expect(mockStorage.setItem).toHaveBeenCalledWith(
      '@MetaMask:vbaTermsOneAccepted:v1:0xabc',
      '{"disclaimerIds":["privacy","terms"]}',
    );
  });

  it('reads a valid acceptance', async () => {
    mockStorage.getItem.mockResolvedValue(
      '{"disclaimerIds":["privacy","terms"]}',
    );

    await expect(getVbaVendorTermsAcceptance('0xAbC')).resolves.toStrictEqual({
      disclaimerIds: ['privacy', 'terms'],
    });
    await expect(hasAcceptedVbaVendorTerms('0xAbC')).resolves.toBe(true);
  });

  it('ignores malformed acceptance data', async () => {
    mockStorage.getItem.mockResolvedValue('not-json');

    await expect(getVbaVendorTermsAcceptance('0xabc')).resolves.toBeNull();
    await expect(hasAcceptedVbaVendorTerms('0xabc')).resolves.toBe(false);
  });

  it('reads a valid acceptance synchronously under the normalized wallet key', () => {
    mockStorage.getItemSync.mockReturnValue('{"disclaimerIds":["terms"]}');

    const result = hasAcceptedVbaVendorTermsSync('0xAbC');

    expect(result).toBe(true);
    expect(mockStorage.getItemSync).toHaveBeenCalledWith(
      '@MetaMask:vbaTermsOneAccepted:v1:0xabc',
    );
  });

  it.each([
    ['no stored acceptance', null],
    ['malformed data', 'not-json'],
    ['an empty disclaimer list', '{"disclaimerIds":[]}'],
  ])('treats %s as not accepted when read synchronously', (_label, stored) => {
    mockStorage.getItemSync.mockReturnValue(stored);

    const result = hasAcceptedVbaVendorTermsSync('0xabc');

    expect(result).toBe(false);
  });
});
