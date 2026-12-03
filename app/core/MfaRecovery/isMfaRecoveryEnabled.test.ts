import { selectMfaRecoveryEnabled } from '../../selectors/featureFlagController/mfaRecovery';
import { isMfaRecoveryConfigured } from '../Engine/controllers/mfa-recovery-controller/config';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';

const mockState = { mockRootState: true };

jest.mock('../redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn(() => mockState) } },
}));
jest.mock('../../selectors/featureFlagController/mfaRecovery', () => ({
  selectMfaRecoveryEnabled: jest.fn(),
}));
jest.mock('../Engine/controllers/mfa-recovery-controller/config', () => ({
  isMfaRecoveryConfigured: jest.fn(),
}));

const mockSelectEnabled = jest.mocked(selectMfaRecoveryEnabled);
const mockIsConfigured = jest.mocked(isMfaRecoveryConfigured);

describe('isMfaRecoveryEnabled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectEnabled.mockReturnValue(true);
    mockIsConfigured.mockReturnValue(true);
  });

  it('is true when the flag is enabled and recovery is configured', () => {
    expect(isMfaRecoveryEnabled()).toBe(true);
  });

  it('reads the flag from the current store state through the app selector', () => {
    isMfaRecoveryEnabled();

    expect(mockSelectEnabled).toHaveBeenCalledWith(mockState);
  });

  it('is false when the flag is off, as when Basic Functionality is off', () => {
    mockSelectEnabled.mockReturnValue(false);

    expect(isMfaRecoveryEnabled()).toBe(false);
  });

  it('is false when recovery is not configured', () => {
    mockIsConfigured.mockReturnValue(false);

    expect(isMfaRecoveryEnabled()).toBe(false);
  });

  it('reads the flag again on every call', () => {
    expect(isMfaRecoveryEnabled()).toBe(true);
    mockSelectEnabled.mockReturnValue(false);
    expect(isMfaRecoveryEnabled()).toBe(false);
  });
});
