import { useNavigation } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { InteractionManager } from 'react-native';
import { strings } from '../../../locales/i18n';
import { expectedWebviewNavigation } from '../../util/test/expectedWebviewNavigation';
import { useDeferredWebviewLink } from './useDeferredWebviewLink';

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

describe('useDeferredWebviewLink', () => {
  const url = 'https://example.com/help';
  const titleKey = 'app_settings.contact_support';
  const navigate = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useNavigation).mockReturnValue({ navigate });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockInteractionQueue(): jest.SpiedFunction<
    typeof InteractionManager.runAfterInteractions
  > {
    return jest
      .spyOn(InteractionManager, 'runAfterInteractions')
      .mockReturnValue({
        cancel: jest.fn(),
        done: jest.fn(),
        then: jest.fn(),
      });
  }

  it('queues the link until interactions finish', () => {
    const queue = mockInteractionQueue();
    const { result } = renderHook(() => useDeferredWebviewLink(url, titleKey));

    act(() => result.current());

    expect(queue).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the Webview with the URL and localized title when the queue runs', async () => {
    const queue = mockInteractionQueue();
    const { result } = renderHook(() => useDeferredWebviewLink(url, titleKey));
    act(() => result.current());
    const [openLink] = queue.mock.calls[0];
    if (typeof openLink !== 'function') {
      throw new Error('Expected a queued Webview callback');
    }

    await act(async () => {
      await openLink();
    });

    expect(navigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({ url, title: strings(titleKey) }),
    );
  });
});
