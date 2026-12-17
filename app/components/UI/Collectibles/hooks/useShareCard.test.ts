import { act, renderHook } from '@testing-library/react-native';
import { Platform, Share } from 'react-native';
import { useShareCard } from './useShareCard';

describe('useShareCard', () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOs,
    });
  });

  it('shares the card name on iOS without the image url', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    const { result } = renderHook(() =>
      useShareCard({
        name: 'Ivysaur',
        imageUrl: 'https://example.com/front.png',
      }),
    );

    await act(async () => {
      await result.current();
    });

    expect(shareSpy).toHaveBeenCalledWith({
      title: 'Ivysaur',
      message: 'Ivysaur',
    });
  });

  it('shares the card name on Android without the image url', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    const { result } = renderHook(() =>
      useShareCard({
        name: 'Ivysaur',
        imageUrl: 'https://example.com/front.png',
      }),
    );

    await act(async () => {
      await result.current();
    });

    expect(shareSpy).toHaveBeenCalledWith({
      title: 'Ivysaur',
      message: 'Ivysaur',
    });
  });

  it('shares an empty message when the card has no name', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    const { result } = renderHook(() =>
      useShareCard({ name: null, imageUrl: 'https://example.com/front.png' }),
    );

    await act(async () => {
      await result.current();
    });

    expect(shareSpy).toHaveBeenCalledWith({ message: '' });
  });

  it('does not open the share sheet without card data', async () => {
    const shareSpy = jest.spyOn(Share, 'share');
    const { result } = renderHook(() => useShareCard(undefined));

    await act(async () => {
      await result.current();
    });

    expect(shareSpy).not.toHaveBeenCalled();
  });
});
