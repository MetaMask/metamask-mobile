import { renderHook } from '@testing-library/react-native';
import {
  usePredictAvailability,
  usePredictPortfolioValue,
  usePredictRegionRestriction,
  type PredictPortfolioValue,
} from '../../../../../UI/PredictNext';
import type { FiatConverter } from '../../types';
import { usePredictSlice } from './usePredictSlice';

jest.mock('../../../../../UI/PredictNext', () => ({
  usePredictAvailability: jest.fn(),
  usePredictPortfolioValue: jest.fn(),
  usePredictRegionRestriction: jest.fn(),
}));

const mockUsePredictAvailability = jest.mocked(usePredictAvailability);
const mockUsePredictPortfolioValue = jest.mocked(usePredictPortfolioValue);
const mockUsePredictRegionRestriction = jest.mocked(
  usePredictRegionRestriction,
);

const double: FiatConverter = (amount) => amount * 2;

const renderSlice = (
  value: PredictPortfolioValue,
  {
    available = true,
    toUserCurrency = double,
    isEdgeBlocked = false,
    isIneligible = false,
  }: {
    available?: boolean;
    toUserCurrency?: FiatConverter;
    isEdgeBlocked?: boolean;
    isIneligible?: boolean;
  } = {},
) => {
  mockUsePredictAvailability.mockReturnValue(available);
  mockUsePredictRegionRestriction.mockReturnValue({
    isEdgeBlocked,
    isIneligible,
  });
  mockUsePredictPortfolioValue.mockReturnValue(value);
  return renderHook(() => usePredictSlice(toUserCurrency)).result.current;
};

describe('usePredictSlice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('converts a ready value into the user currency', () => {
    const slice = renderSlice({ status: 'ready', valueUsd: 60 });

    expect(slice).toEqual({
      key: 'predict',
      isVisible: true,
      status: 'ready',
      valueFiat: 120,
    });
  });

  it('keeps a zero value hidden as ineligible', () => {
    const slice = renderSlice({ status: 'ready', valueUsd: 0 });

    expect(slice).toMatchObject({ status: 'ineligible', isVisible: false });
  });

  it.each([
    ['absent', undefined],
    ['not a number', Number.NaN],
    ['infinite', Number.POSITIVE_INFINITY],
  ])(
    'reports an error, not zero, for a ready value that is %s',
    (_case, valueUsd) => {
      const slice = renderSlice({
        status: 'ready',
        valueUsd,
      } as unknown as PredictPortfolioValue);

      expect(slice.status).toBe('error');
      expect(slice.isVisible).toBe(true);
    },
  );

  it.each([
    ['unavailable', () => undefined],
    ['not finite', () => Number.NaN],
  ])(
    'reports an error when the fiat conversion is %s',
    (_case, toUserCurrency) => {
      const slice = renderSlice(
        { status: 'ready', valueUsd: 60 },
        { toUserCurrency },
      );

      expect(slice.status).toBe('error');
      expect(slice.valueFiat).toBe(0);
    },
  );

  it.each(['loading', 'error'] as const)(
    'passes %s through without a value',
    (status) => {
      const slice = renderSlice({ status });

      expect(slice).toEqual({
        key: 'predict',
        isVisible: true,
        status,
        valueFiat: 0,
      });
    },
  );

  it('hides the slice as ineligible while Predict is unavailable', () => {
    const slice = renderSlice({ status: 'unavailable' }, { available: false });

    expect(slice.status).toBe('ineligible');
    expect(slice.isVisible).toBe(false);
  });

  it('hides the slice as ineligible when the Active Venue has no value yet', () => {
    const slice = renderSlice({ status: 'unavailable' }, { available: true });

    expect(slice.status).toBe('ineligible');
    expect(slice.isVisible).toBe(false);
  });

  it('stays ineligible while Predict is unavailable, whatever the value says', () => {
    const slice = renderSlice(
      { status: 'ready', valueUsd: 60 },
      { available: false },
    );

    expect(slice.status).toBe('ineligible');
    expect(slice.isVisible).toBe(false);
  });

  describe('region restriction', () => {
    it('hides a zero balance when the user is ineligible', () => {
      const slice = renderSlice(
        { status: 'ready', valueUsd: 0 },
        { isIneligible: true },
      );

      expect(slice).toMatchObject({ status: 'ineligible', isVisible: false });
    });

    it('hides a zero balance when Polymarket is edge blocked', () => {
      const slice = renderSlice(
        { status: 'ready', valueUsd: 0 },
        { isEdgeBlocked: true },
      );

      expect(slice).toMatchObject({ status: 'ineligible', isVisible: false });
    });

    it('still shows a balance for an ineligible user', () => {
      const slice = renderSlice(
        { status: 'ready', valueUsd: 25 },
        { isIneligible: true },
      );

      expect(slice).toMatchObject({
        status: 'ready',
        valueFiat: 50,
        isVisible: true,
      });
    });

    it('still shows a balance when the Polymarket edge blocks the region', () => {
      const slice = renderSlice(
        { status: 'ready', valueUsd: 25 },
        { isEdgeBlocked: true },
      );

      expect(slice).toMatchObject({
        status: 'ready',
        valueFiat: 50,
        isVisible: true,
      });
    });

    it('shows a partial balance when positions could not be read', () => {
      const slice = renderSlice(
        { status: 'partial', valueUsd: 25 },
        { isEdgeBlocked: true },
      );

      expect(slice).toMatchObject({
        status: 'partial',
        valueFiat: 50,
        isVisible: true,
      });
    });

    it('treats a failed read as ineligible when Polymarket is edge blocked', () => {
      const slice = renderSlice({ status: 'error' }, { isEdgeBlocked: true });

      expect(slice).toMatchObject({ status: 'ineligible', isVisible: false });
    });

    it('hides a failed read for an ineligible user instead of showing an error row', () => {
      const slice = renderSlice({ status: 'error' }, { isIneligible: true });

      expect(slice).toMatchObject({ status: 'ineligible', isVisible: false });
    });

    it('keeps a failed read as an error for an eligible user', () => {
      const slice = renderSlice({ status: 'error' });

      expect(slice).toMatchObject({ status: 'error', isVisible: true });
    });
  });
});
