import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { useSetPerpsDefaultExchange } from './useSetPerpsDefaultExchange';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      setDefaultProvider: jest.fn(),
    },
  },
}));

const mockTrack = jest.fn();
jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: (): { track: typeof mockTrack } => ({
    track: mockTrack,
  }),
}));

const mockUseSelector = useSelector as jest.Mock;
const mockSetDefaultProvider = jest.mocked(
  Engine.context.PerpsController.setDefaultProvider,
);

describe('useSetPerpsDefaultExchange', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue('hyperliquid');
  });

  it('accepts a repeat of the saved venue without an interaction event', () => {
    mockSetDefaultProvider.mockReturnValue({
      success: true,
      defaultProvider: 'hyperliquid',
    });
    const { result } = renderHook(() => useSetPerpsDefaultExchange());

    let accepted = false;
    act(() => {
      accepted = result.current('hyperliquid');
    });

    expect(accepted).toBe(true);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
