import { renderHook } from '@testing-library/react-native';
import { useSelectedAccountGroupAccountType } from './useSelectedAccountGroupAccountType';

const mockSelectInternalAccountsByGroup = jest.fn(() => []);
let mockSelectedAccountGroupId: string | undefined = 'entropy:wallet/0';

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: unknown) => {
    const { selectSelectedAccountGroupId } = jest.requireActual(
      '../../selectors/multichainAccounts/accountTreeController',
    );
    const { selectInternalAccountsByGroupId } = jest.requireActual(
      '../../selectors/multichainAccounts/accounts',
    );
    if (selector === selectSelectedAccountGroupId) {
      return mockSelectedAccountGroupId;
    }
    if (selector === selectInternalAccountsByGroupId) {
      return mockSelectInternalAccountsByGroup;
    }
    return undefined;
  }),
}));

jest.mock('./addressListViewedTracking', () => ({
  getAddressListViewedAccountType: jest.fn(() => 'eip155:eoa'),
}));

describe('useSelectedAccountGroupAccountType', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedAccountGroupId = 'entropy:wallet/0';
    mockSelectInternalAccountsByGroup.mockReturnValue([]);
  });

  it('returns the account type for the selected group', () => {
    const { result } = renderHook(() => useSelectedAccountGroupAccountType());

    expect(mockSelectInternalAccountsByGroup).toHaveBeenCalledWith(
      'entropy:wallet/0',
    );
    expect(result.current).toBe('eip155:eoa');
  });

  it('passes an empty account list when no group is selected', () => {
    mockSelectedAccountGroupId = undefined;
    const { getAddressListViewedAccountType } = jest.requireMock(
      './addressListViewedTracking',
    );

    const { result } = renderHook(() => useSelectedAccountGroupAccountType());

    expect(mockSelectInternalAccountsByGroup).not.toHaveBeenCalled();
    expect(getAddressListViewedAccountType).toHaveBeenCalledWith([]);
    expect(result.current).toBe('eip155:eoa');
  });
});
