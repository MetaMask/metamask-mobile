import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import {
  getCardUkMigrationUpdateBadgeSeverity,
  isCardUkMigrationEligible,
  isCardUsMigrationEligible,
  type CardUkMigrationState,
} from '../../../../selectors/featureFlagController/card';
import { useCardUkMigrationState } from './useCardUkMigrationState';
import { useCardUkMigrationUpdateBadge } from './useCardUkMigrationUpdateBadge';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../selectors/cardController', () => ({
  selectCardActiveProviderId: jest.fn(),
  selectCardLinks: jest.fn(),
  selectCardMigrationRegionCode: jest.fn(),
  selectHasCompletedCardMigration: jest.fn(),
}));

jest.mock('../../../../selectors/featureFlagController/card', () => ({
  getCardUkMigrationUpdateBadgeSeverity: jest.fn(),
  isCardUkMigrationEligible: jest.fn(),
  isCardUsMigrationEligible: jest.fn(),
}));

jest.mock('./useCardUkMigrationState', () => ({
  useCardUkMigrationState: jest.fn(),
}));

jest.mock('./useCardUsMigrationState', () => ({
  useCardUsMigrationState: jest.fn(() => ({
    state: { phase: 'off', isActive: false, deadline: null },
    refresh: jest.fn(),
  })),
}));

jest.mock('./useImmersveFundingChannel', () => ({
  useIsImmersveMoneyAccountCountry: jest.fn(() => false),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockIsCardUkMigrationEligible = jest.mocked(isCardUkMigrationEligible);
const mockIsCardUsMigrationEligible = jest.mocked(isCardUsMigrationEligible);
const mockGetCardUkMigrationUpdateBadgeSeverity = jest.mocked(
  getCardUkMigrationUpdateBadgeSeverity,
);
const mockUseCardUkMigrationState = jest.mocked(useCardUkMigrationState);

const migrationState: CardUkMigrationState = {
  phase: 'soft',
  isActive: true,
  deadline: new Date('2026-09-30T23:59:59.999Z'),
};

describe('useCardUkMigrationUpdateBadge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValueOnce('baanx').mockReturnValueOnce('GB');
    mockUseCardUkMigrationState.mockReturnValue({
      state: migrationState,
      refresh: jest.fn(),
    });
  });

  it('returns schedule severity for an eligible Baanx UK user', () => {
    mockIsCardUkMigrationEligible.mockReturnValue(true);
    mockGetCardUkMigrationUpdateBadgeSeverity.mockReturnValue('warning');

    const { result } = renderHook(() => useCardUkMigrationUpdateBadge());

    expect(mockIsCardUkMigrationEligible).toHaveBeenCalledWith(migrationState, {
      providerId: 'baanx',
      regionCode: 'GB',
      hasCompletedMigration: undefined,
    });
    expect(result.current).toBe('warning');
  });

  it('uses the Immersve region when residence is absent', () => {
    mockUseSelector.mockReset();
    mockUseSelector
      .mockReturnValueOnce('baanx')
      .mockReturnValueOnce('US')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([]);
    mockIsCardUkMigrationEligible.mockReturnValue(false);
    mockIsCardUsMigrationEligible.mockReturnValue(true);
    mockGetCardUkMigrationUpdateBadgeSeverity.mockReturnValue('warning');

    const { result } = renderHook(() => useCardUkMigrationUpdateBadge());

    expect(mockIsCardUsMigrationEligible).toHaveBeenCalledWith(
      expect.objectContaining({ phase: 'off' }),
      expect.objectContaining({ regionCode: 'US' }),
    );
    expect(result.current).toBe('warning');
  });

  it('returns null without evaluating severity for an ineligible user', () => {
    mockIsCardUkMigrationEligible.mockReturnValue(false);
    mockIsCardUsMigrationEligible.mockReturnValue(false);

    const { result } = renderHook(() => useCardUkMigrationUpdateBadge());

    expect(mockGetCardUkMigrationUpdateBadgeSeverity).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });
});
