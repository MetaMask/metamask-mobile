import { Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Logger from '../../../../util/Logger';
import { openPredictLink } from './openPredictLink';

jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: {
    isAvailable: jest.fn(),
    open: jest.fn(),
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

const TERMS_URL = 'https://kalshi.com/regulatory/agreement';

describe('openPredictLink', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    openURL.mockRestore();
  });

  it('opens the link in the in-app browser when it is available', async () => {
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
    jest.mocked(InAppBrowser.open).mockResolvedValue({ type: 'cancel' });

    await openPredictLink(TERMS_URL);

    expect(InAppBrowser.open).toHaveBeenCalledWith(TERMS_URL);
    expect(openURL).not.toHaveBeenCalled();
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('falls back to Linking when the in-app browser is unavailable', async () => {
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(false);

    await openPredictLink(TERMS_URL);

    expect(InAppBrowser.open).not.toHaveBeenCalled();
    expect(openURL).toHaveBeenCalledWith(TERMS_URL);
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('falls back to Linking and logs when the in-app browser fails to open', async () => {
    const error = new Error('no browser');
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
    jest.mocked(InAppBrowser.open).mockRejectedValue(error);

    await openPredictLink(TERMS_URL);

    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
    expect(openURL).toHaveBeenCalledWith(TERMS_URL);
  });

  it('falls back to Linking and logs when the availability check throws', async () => {
    const error = new Error('no native module');
    jest.mocked(InAppBrowser.isAvailable).mockRejectedValue(error);

    await openPredictLink(TERMS_URL);

    expect(InAppBrowser.open).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
    expect(openURL).toHaveBeenCalledWith(TERMS_URL);
  });

  it('runs the caller fallback instead of Linking', async () => {
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(false);
    const fallback = jest.fn();

    await openPredictLink(TERMS_URL, { fallback });

    expect(fallback).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('skips a repeat tap while another in-app browser is on screen', async () => {
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
    jest
      .mocked(InAppBrowser.open)
      .mockRejectedValue(
        new Error('Another InAppBrowser is already being presented.'),
      );

    await openPredictLink(TERMS_URL);

    expect(openURL).not.toHaveBeenCalled();
    expect(Logger.error).not.toHaveBeenCalled();
    expect(Logger.log).toHaveBeenCalledTimes(1);
  });

  it('opens a link after an earlier one, with no state held between calls', async () => {
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
    jest
      .mocked(InAppBrowser.open)
      .mockRejectedValueOnce(
        new Error('Another InAppBrowser is already being presented.'),
      )
      .mockResolvedValue({ type: 'cancel' });

    await openPredictLink(TERMS_URL);
    await openPredictLink(TERMS_URL);

    expect(InAppBrowser.open).toHaveBeenCalledTimes(2);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('logs and resolves, never rejects, when the fallback fails', async () => {
    const error = new Error('cannot open');
    jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(false);
    openURL.mockRejectedValue(error);

    await expect(openPredictLink(TERMS_URL)).resolves.toBeUndefined();

    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
  });
});
