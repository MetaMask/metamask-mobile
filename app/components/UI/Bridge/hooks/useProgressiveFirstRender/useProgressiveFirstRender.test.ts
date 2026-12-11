import { act, renderHook } from '@testing-library/react-native';
import { useProgressiveFirstRender } from '.';
import { swapQuoteFetchTrace } from '../../utils/swapQuoteFetchTrace';

let mockVariant = 'control';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../utils/firstQuoteFlushAbTestConfig', () => ({
  ...jest.requireActual('../../utils/firstQuoteFlushAbTestConfig'),
  selectFirstQuoteAbTestVariant: () => mockVariant,
}));

jest.mock('../../utils/swapQuoteFetchTrace', () => ({
  swapQuoteFetchTrace: { deferEnd: jest.fn(), endDeferred: jest.fn() },
}));

const renderWithQuote = (hasUsableQuote: boolean) =>
  renderHook(
    ({ hasQuote }: { hasQuote: boolean }) =>
      useProgressiveFirstRender(hasQuote),
    { initialProps: { hasQuote: hasUsableQuote } },
  );

const nextFrame = () =>
  act(() => {
    jest.advanceTimersByTime(20);
  });

describe('useProgressiveFirstRender', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockVariant = 'control';
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders details with the first quote in control and marks them rendered', () => {
    const { result, rerender } = renderWithQuote(false);

    rerender({ hasQuote: true });

    expect(result.current).toBe(false);
    expect(swapQuoteFetchTrace.deferEnd).not.toHaveBeenCalled();
    expect(swapQuoteFetchTrace.endDeferred).toHaveBeenCalledWith(
      'details_rendered_ms',
    );
  });

  it('renders only the headline for the first quote in treatment, then details one frame later', () => {
    mockVariant = 'treatment';
    const { result, rerender } = renderWithQuote(false);

    rerender({ hasQuote: true });

    expect(result.current).toBe(true);
    expect(swapQuoteFetchTrace.deferEnd).toHaveBeenCalledTimes(1);
    expect(swapQuoteFetchTrace.endDeferred).not.toHaveBeenCalled();

    nextFrame();

    expect(result.current).toBe(false);
    expect(swapQuoteFetchTrace.endDeferred).toHaveBeenCalledWith(
      'details_rendered_ms',
    );
  });

  it('keeps details for later quotes and defers again after quotes clear in treatment', () => {
    mockVariant = 'treatment';
    const { result, rerender } = renderWithQuote(false);
    rerender({ hasQuote: true });
    nextFrame();

    rerender({ hasQuote: true });
    expect(result.current).toBe(false);

    rerender({ hasQuote: false });
    rerender({ hasQuote: true });
    expect(result.current).toBe(true);
    expect(swapQuoteFetchTrace.deferEnd).toHaveBeenCalledTimes(2);
  });

  it('does not defer a quote already shown on mount in treatment', () => {
    mockVariant = 'treatment';

    const { result } = renderWithQuote(true);

    expect(result.current).toBe(false);
    expect(swapQuoteFetchTrace.deferEnd).not.toHaveBeenCalled();
  });

  it('releases a held trace end on unmount', () => {
    const { unmount } = renderWithQuote(false);

    unmount();

    expect(swapQuoteFetchTrace.endDeferred).toHaveBeenCalledWith();
  });
});
