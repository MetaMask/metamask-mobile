import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { toast } from '@metamask/design-system-react-native';
import { isWatchOnlyAccount } from '../../util/address';
import {
  setWatchOnlyBuildEnv,
  withWatchOnlyBuildEnabled,
} from '../../util/test/watchOnlyBuildEnv';
import { useWatchOnlyGuard } from './useWatchOnlyGuard';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../util/address', () => ({
  ...jest.requireActual('../../util/address'),
  isWatchOnlyAccount: jest.fn(),
}));

// Refusal and pass-through are covered by the Perps watch-only view tests.
describe('useWatchOnlyGuard', () => {
  withWatchOnlyBuildEnabled();

  it('skips the keyring lookup when the watch-only build gate is off', () => {
    jest
      .mocked(useSelector)
      .mockReturnValue('0x0000000000000000000000000000000000000001');
    jest.mocked(isWatchOnlyAccount).mockReturnValue(true);
    setWatchOnlyBuildEnv('production');
    const { result } = renderHook(() => useWatchOnlyGuard());

    const refused = result.current.guard();

    expect(refused).toBe(false);
    expect(isWatchOnlyAccount).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
