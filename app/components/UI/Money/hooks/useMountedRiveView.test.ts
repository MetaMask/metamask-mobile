import { act, renderHook } from '@testing-library/react-native';
import { useRive, type RiveViewRef } from '@rive-app/react-native';
import { useMountedRiveView } from './useMountedRiveView';

jest.mock('@rive-app/react-native', () => ({
  useRive: jest.fn(),
}));

const mockUseRive = jest.mocked(useRive);

interface Deferred {
  promise: Promise<boolean>;
  resolve: (ready: boolean) => void;
}

const createDeferred = (): Deferred => {
  let resolve: (ready: boolean) => void = () => undefined;
  const promise = new Promise<boolean>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

/** A view whose own awaitViewReady() stays pending unless one is given. */
const makeViewRef = (
  id: string,
  ready: Promise<boolean> = new Promise<boolean>(() => undefined),
): RiveViewRef =>
  ({
    id,
    awaitViewReady: jest.fn(async () => ready),
  }) as unknown as RiveViewRef;

describe('useMountedRiveView', () => {
  const mockSetHybridRef = jest.fn();
  let currentRiveViewRef: RiveViewRef | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    currentRiveViewRef = undefined;
    mockUseRive.mockImplementation(() => ({
      riveRef: { current: null },
      riveViewRef: currentRiveViewRef,
      setHybridRef: { f: mockSetHybridRef },
    }));
  });

  it('returns null until the mounted view reports the node matching riveViewRef', () => {
    const viewA = makeViewRef('a');
    currentRiveViewRef = viewA;

    const { result, rerender } = renderHook(
      (props: { isMounted: boolean; viewKey?: string }) =>
        useMountedRiveView(props),
      { initialProps: { isMounted: true, viewKey: 'ArtboardA' } },
    );

    expect(result.current.riveViewRef).toBeNull();

    act(() => {
      result.current.hybridRef.f(viewA);
    });
    expect(mockSetHybridRef).toHaveBeenCalledWith(viewA);
    expect(result.current.riveViewRef).toBe(viewA);

    rerender({ isMounted: true, viewKey: 'ArtboardA' });
    expect(result.current.riveViewRef).toBe(viewA);
  });

  it('rejects a stale riveViewRef from a previous node or viewKey', () => {
    const viewA = makeViewRef('a');
    const viewB = makeViewRef('b');
    currentRiveViewRef = viewA;

    const { result, rerender } = renderHook(
      (props: { isMounted: boolean; viewKey?: string }) =>
        useMountedRiveView(props),
      { initialProps: { isMounted: true, viewKey: 'ArtboardA' } },
    );

    act(() => {
      result.current.hybridRef.f(viewA);
    });
    expect(result.current.riveViewRef).toBe(viewA);

    // Artboard switches while riveViewRef still holds the old node.
    rerender({ isMounted: true, viewKey: 'ArtboardB' });
    expect(result.current.riveViewRef).toBeNull();

    // New view mounts and reports viewB before useRive updates riveViewRef.
    act(() => {
      result.current.hybridRef.f(viewB);
    });
    expect(result.current.riveViewRef).toBeNull();

    // Once useRive updates riveViewRef to viewB, it becomes ready.
    currentRiveViewRef = viewB;
    rerender({ isMounted: true, viewKey: 'ArtboardB' });
    expect(result.current.riveViewRef).toBe(viewB);
  });

  it('clears readiness when unmounted and stays unready if stale ref persists on remount', () => {
    const viewA = makeViewRef('a');
    currentRiveViewRef = viewA;

    const { result, rerender } = renderHook(
      (props: { isMounted: boolean }) => useMountedRiveView(props),
      { initialProps: { isMounted: true } },
    );

    act(() => {
      result.current.hybridRef.f(viewA);
    });
    expect(result.current.riveViewRef).toBe(viewA);

    rerender({ isMounted: false });
    expect(result.current.riveViewRef).toBeNull();

    // Re-mounting while useRive still holds the old viewA must wait for a new ref callback.
    rerender({ isMounted: true });
    expect(result.current.riveViewRef).toBeNull();
  });

  it('becomes ready once the current node resolves awaitViewReady, even while useRive holds an older node', async () => {
    const viewA = makeViewRef('a');
    const readyB = createDeferred();
    const viewB = makeViewRef('b', readyB.promise);
    currentRiveViewRef = viewA;
    const { result, rerender } = renderHook(
      (props: { viewKey: string }) => useMountedRiveView(props),
      { initialProps: { viewKey: '0' } },
    );
    act(() => {
      result.current.hybridRef.f(viewA);
    });
    rerender({ viewKey: '1' });

    act(() => {
      result.current.hybridRef.f(viewB);
    });
    await act(async () => {
      readyB.resolve(true);
    });

    expect(viewB.awaitViewReady).toHaveBeenCalledTimes(1);
    expect(result.current.riveViewRef).toBe(viewB);
  });

  it('ignores a stale node that resolves awaitViewReady after the current node', async () => {
    const readyA = createDeferred();
    const readyB = createDeferred();
    const viewA = makeViewRef('a', readyA.promise);
    const viewB = makeViewRef('b', readyB.promise);
    const { result, rerender } = renderHook(
      (props: { viewKey: string }) => useMountedRiveView(props),
      { initialProps: { viewKey: '0' } },
    );
    act(() => {
      result.current.hybridRef.f(viewA);
    });
    rerender({ viewKey: '1' });
    act(() => {
      result.current.hybridRef.f(viewB);
    });
    await act(async () => {
      readyB.resolve(true);
    });

    await act(async () => {
      readyA.resolve(true);
    });

    expect(result.current.riveViewRef).toBe(viewB);
  });

  it('stays ready when the same node is reported again', async () => {
    const readyA = createDeferred();
    const viewA = makeViewRef('a', readyA.promise);
    const { result } = renderHook(() => useMountedRiveView());
    act(() => {
      result.current.hybridRef.f(viewA);
    });
    await act(async () => {
      readyA.resolve(true);
    });
    jest
      .mocked(viewA.awaitViewReady)
      .mockImplementationOnce(async () => new Promise(() => undefined));

    act(() => {
      result.current.hybridRef.f(viewA);
    });

    expect(viewA.awaitViewReady).toHaveBeenCalledTimes(2);
    expect(result.current.riveViewRef).toBe(viewA);
  });

  it('stays unready when the current node reports it is not ready', async () => {
    const readyA = createDeferred();
    const viewA = makeViewRef('a', readyA.promise);
    const { result } = renderHook(() => useMountedRiveView());
    act(() => {
      result.current.hybridRef.f(viewA);
    });

    await act(async () => {
      readyA.resolve(false);
    });

    expect(result.current.riveViewRef).toBeNull();
  });

  it('keeps hybridRef referentially stable when viewKey does not change', () => {
    const { result, rerender } = renderHook(
      (props: { isMounted: boolean; viewKey?: string }) =>
        useMountedRiveView(props),
      { initialProps: { isMounted: true, viewKey: 'ArtboardA' } },
    );

    const firstRef = result.current.hybridRef;
    rerender({ isMounted: true, viewKey: 'ArtboardA' });

    expect(result.current.hybridRef).toBe(firstRef);
  });
});
