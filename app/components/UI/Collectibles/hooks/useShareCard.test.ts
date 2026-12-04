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

  it('passes the image as url on iOS', async () => {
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
      url: 'https://example.com/front.png',
    });
  });

  it('puts name and image in message on Android', async () => {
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
      message: 'Ivysaur\n\nhttps://example.com/front.png',
    });
  });

  it('falls back to name only when there is no image', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction' });
    const { result } = renderHook(() =>
      useShareCard({ name: 'Ivysaur', imageUrl: null }),
    );

    await act(async () => {
      await result.current();
    });

    expect(shareSpy).toHaveBeenCalledWith({
      title: 'Ivysaur',
      message: 'Ivysaur',
    });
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
