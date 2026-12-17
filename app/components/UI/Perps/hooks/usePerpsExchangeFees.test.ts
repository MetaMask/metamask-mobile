import { renderHook, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import Logger from '../../../../util/Logger';
import { usePerpsExchangeFees } from './usePerpsExchangeFees';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      calculateFees: jest.fn(),
    },
  },
}));

const calculateFees = Engine.context.PerpsController.calculateFees as jest.Mock;

describe('usePerpsExchangeFees', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads maker and taker rates for each default-exchange venue', async () => {
    calculateFees.mockImplementation(
      async ({
        providerId,
        isMaker,
      }: {
        providerId: string;
        isMaker: boolean;
      }) => ({
        feeRate:
          providerId === PROVIDER_CONFIG.LighterProvider
            ? isMaker
              ? 0.0002
              : 0.0005
            : isMaker
              ? 0.00015
              : 0.00045,
      }),
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        maker: 0.0002,
        taker: 0.0005,
      }),
    );
    expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
      maker: 0.00015,
      taker: 0.00045,
    });
  });

  it('reports an empty quote for a venue whose fee request fails', async () => {
    calculateFees.mockImplementation(
      async ({ providerId }: { providerId: string }) => {
        if (providerId === PROVIDER_CONFIG.LighterProvider) {
          throw new Error('quote unavailable');
        }
        return { feeRate: 0.0004 };
      },
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
        maker: 0.0004,
        taker: 0.0004,
      }),
    );
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({});
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'quote unavailable' }),
      expect.objectContaining({
        context: expect.objectContaining({
          name: 'usePerpsExchangeFees.loadFees',
          data: { providerId: PROVIDER_CONFIG.LighterProvider },
        }),
      }),
    );
  });
});
