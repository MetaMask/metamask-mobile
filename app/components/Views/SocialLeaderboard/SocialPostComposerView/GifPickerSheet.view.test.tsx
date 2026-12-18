/**
 * Component-view tests for the composer GIF picker.
 *
 * Real Redux flags, Social session and query options; mocked HTTP responses.
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/Views/SocialLeaderboard/SocialPostComposerView/GifPickerSheet.view.test.tsx --runInBand --silent --coverage=false
 */
import '../../../../../tests/component-view/mocks';
import '../../../../../tests/component-view/api-mocking/socialSession';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '#app/__mocks__/@react-native-community/netinfo';
import {
  createGifItem,
  createGifPageResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import AppConstants from '#app/core/AppConstants';
import { stubFetchOrigin } from '../../../../../tests/component-view/api-mocking/fetchStub';
import { strings } from '../../../../../locales/i18n';
import {
  gifPickerSheetHarness,
  renderGifPickerSheet,
} from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { GifPickerSheetSelectorsIDs } from './GifPickerSheet.testIds';

const GIF_URL = 'https://static.klipy.com/md.gif';
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
let restoreGifs: (() => void) | undefined;

function setupGifs(failFirst = false) {
  const request = jest.fn<void, [{ url: string }]>();
  let failed = false;
  restoreGifs = stubFetchOrigin(
    AppConstants.SOCIAL_API_URL,
    ({ url }): Promise<Response> | undefined => {
      request({ url });
      const { pathname } = new URL(url);
      if (pathname === '/api/v1/gifs/search') {
        return Promise.resolve(
          jsonResponse(
            createGifPageResponse({
              data: {
                data: [
                  createGifItem({
                    id: 'cheers',
                    file: { md: { gif: { url: GIF_URL } } },
                  }),
                ],
              },
            }),
          ),
        );
      }
      if (pathname === '/api/v1/gifs/trending') {
        if (failFirst && !failed) {
          failed = true;
          return Promise.resolve(jsonResponse({}, 429));
        }
        return Promise.resolve(jsonResponse(createGifPageResponse()));
      }
      return undefined;
    },
  );
  return request;
}

describe('GifPickerSheet', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    gifPickerSheetHarness.onSelect.mockReset();
    gifPickerSheetHarness.onClose.mockReset();
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    restoreGifs?.();
    restoreGifs = undefined;
  });

  it('keeps searches local while offline', () => {
    netInfoMock.__resetMockNetInfo();
    const request = setupGifs();
    renderGifPickerSheet({ presetOptions: { gifApiEnabled: true } });

    fireEvent.changeText(
      screen.getByTestId(GifPickerSheetSelectorsIDs.SEARCH_INPUT),
      'cat',
    );

    expect(screen.getByText(strings('offline_mode.title'))).toBeOnTheScreen();
    expect(request).not.toHaveBeenCalled();
  });

  it('loads trending GIFs, searches, and selects the full GIF through the social API', async () => {
    const request = setupGifs();
    renderGifPickerSheet({ presetOptions: { gifApiEnabled: true } });

    await screen.findByTestId(GifPickerSheetSelectorsIDs.item('paper-fold-1'));
    fireEvent.changeText(
      screen.getByTestId(GifPickerSheetSelectorsIDs.SEARCH_INPUT),
      ' cheers ',
    );
    fireEvent.press(
      await screen.findByTestId(GifPickerSheetSelectorsIDs.item('cheers')),
    );

    expect(gifPickerSheetHarness.onSelect).toHaveBeenCalledWith(GIF_URL);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining('q=cheers') }),
    );
  });

  it('shows the Klipy missing-key message when aiSocialGifApi is off', async () => {
    const request = setupGifs();
    renderGifPickerSheet();

    await screen.findByText(
      strings('social_leaderboard.composer.gifs_missing_key'),
    );
    expect(screen.queryByTestId(GifPickerSheetSelectorsIDs.RETRY)).toBeNull();
    expect(request).not.toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining('/gifs/') }),
    );

    fireEvent.press(
      screen.getByTestId(GifPickerSheetSelectorsIDs.CLOSE_BUTTON),
    );

    expect(gifPickerSheetHarness.onClose).toHaveBeenCalled();
  });

  it('shows an error and reloads GIFs from the social API on retry', async () => {
    setupGifs(true);
    renderGifPickerSheet({ presetOptions: { gifApiEnabled: true } });

    await screen.findByText(strings('social_leaderboard.composer.gifs_error'));

    fireEvent.press(screen.getByTestId(GifPickerSheetSelectorsIDs.RETRY));

    await waitFor(() =>
      expect(
        screen.getByTestId(GifPickerSheetSelectorsIDs.item('paper-fold-1')),
      ).toBeOnTheScreen(),
    );
  });
});
