import React from 'react';
import { render } from '@testing-library/react-native';
import ExtensionHandoffAnimation from './ExtensionHandoffAnimation';
import { getHardwareTier } from '../../../util/deviceCapability';

jest.mock('../../../animations/loading_mm_fox.riv', () => 'mock-rive-file');

jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

const mockGetHardwareTier = getHardwareTier as jest.MockedFunction<
  typeof getHardwareTier
>;

describe('ExtensionHandoffAnimation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetHardwareTier.mockReturnValue('HIGH');
  });

  it('renders the supplied loading fox animation', () => {
    const { getByTestId } = render(<ExtensionHandoffAnimation />);

    expect(getByTestId('extension-handoff-fox')).toBeOnTheScreen();
  });

  it('falls back to a static loader on LOW hardware', () => {
    mockGetHardwareTier.mockReturnValue('LOW');

    const { getByTestId, queryByTestId } = render(
      <ExtensionHandoffAnimation />,
    );

    expect(getByTestId('extension-handoff-static-loader')).toBeOnTheScreen();
    expect(queryByTestId('extension-handoff-fox')).toBeNull();
  });
});
