import { act, renderHook } from '@testing-library/react-native';
import { useProgressiveFirstRender } from '.';

let mockVariant = 'control';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../utils/firstQuoteFlushAbTestConfig', () => ({
  ...jest.requireActual('../../utils/firstQuoteFlushAbTestConfig'),
  selectFirstQuoteAbTestVariant: () => mockVariant,
}));

let renderCount = 0;
const renderWithQuote = (hasUsableQuote: boolean) =>
  renderHook(
    ({ hasQuote }: { hasQuote: boolean }) => {
      renderCount += 1;
      return useProgressiveFirstRender(hasQuote);
    },
    { initialProps: { hasQuote: hasUsableQuote } },
  );

const nextFrame = () =>
  act(() => {
    jest.advanceTimersByTime(20);
  });

describe('useProgressiveFirstRender', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockVariant = 'control';
    renderCount = 0;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders details with the first quote in control', () => {
    const { result, rerender } = renderWithQuote(false);

    rerender({ hasQuote: true });

    expect(result.current).toBe(false);
  });

  it('renders only the headline for the first quote in treatment until the next frame, across re-renders', () => {
    mockVariant = 'treatment';
    const { result, rerender } = renderWithQuote(false);

    rerender({ hasQuote: true });
    expect(result.current).toBe(true);
    rerender({ hasQuote: true });
    expect(result.current).toBe(true);

    nextFrame();

    expect(result.current).toBe(false);
  });

  it('keeps details for later quotes and defers again after quotes clear in treatment, without re-rendering on clear', () => {
    mockVariant = 'treatment';
    const { result, rerender } = renderWithQuote(false);
    rerender({ hasQuote: true });
    nextFrame();

    rerender({ hasQuote: true });
    expect(result.current).toBe(false);

    const rendersBeforeClear = renderCount;
    rerender({ hasQuote: false });
    expect(renderCount).toBe(rendersBeforeClear + 1);

    rerender({ hasQuote: true });
    expect(result.current).toBe(true);
  });

  it('does not defer a quote already shown when the variant flips to treatment', () => {
    const { result, rerender } = renderWithQuote(false);
    rerender({ hasQuote: true });

    mockVariant = 'treatment';
    rerender({ hasQuote: true });

    expect(result.current).toBe(false);
  });

  it('does not defer a quote already shown on mount in treatment', () => {
    mockVariant = 'treatment';

    const { result } = renderWithQuote(true);

    expect(result.current).toBe(false);
  });
});
