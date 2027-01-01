import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import PerpsSectionWithProvider from './PerpsSectionWithProvider';

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: jest.fn(),
    }),
    useIsFocused: () => true,
  };
});

jest.mock('../../../../UI/Perps', () => ({
  selectPerpsEnabledFlag: jest.fn(() => true),
}));

jest.mock('../../../../UI/Perps/providers/PerpsConnectionProvider', () => ({
  PerpsConnectionProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

jest.mock('../../../../UI/Perps/providers/PerpsStreamManager', () => ({
  PerpsStreamProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

jest.mock('./PerpsSection', () => {
  const RN = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const MockPerpsSection = () =>
    ReactActual.createElement(RN.Text, null, 'PerpsSection');
  return {
    __esModule: true,
    PerpsSection: MockPerpsSection,
    default: MockPerpsSection,
  };
});

describe('PerpsSectionWithProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .requireMock('../../../../UI/Perps')
      .selectPerpsEnabledFlag.mockReturnValue(true);
  });

  it('renders PerpsSection when perps is enabled', () => {
    renderWithProvider(
      <PerpsSectionWithProvider sectionIndex={0} totalSectionsLoaded={5} />,
    );

    expect(screen.getByText('PerpsSection')).toBeOnTheScreen();
  });

  it('returns null when perps is disabled', () => {
    jest
      .requireMock('../../../../UI/Perps')
      .selectPerpsEnabledFlag.mockReturnValue(false);

    const { toJSON } = renderWithProvider(
      <PerpsSectionWithProvider sectionIndex={0} totalSectionsLoaded={5} />,
    );

    expect(toJSON()).toBeNull();
  });

  describe('with a local flag of true', () => {
    const originalFlag = process.env.MM_PERPS_ENABLED;

    beforeEach(() => {
      process.env.MM_PERPS_ENABLED = 'true';
      jest
        .requireMock('../../../../UI/Perps')
        .selectPerpsEnabledFlag.mockImplementation(
          jest.requireActual('../../../../UI/Perps/selectors/featureFlags')
            .selectPerpsEnabledFlag,
        );
    });

    afterEach(() => {
      process.env.MM_PERPS_ENABLED = originalFlag;
    });

    it.each([true, false])(
      'follows Basic functionality when it is %s',
      (basicFunctionalityEnabled) => {
        renderWithProvider(
          <PerpsSectionWithProvider sectionIndex={0} totalSectionsLoaded={5} />,
          {
            state: {
              settings: { basicFunctionalityEnabled },
              engine: { backgroundState: {} },
            },
          },
        );

        expect(screen.queryAllByText('PerpsSection')).toHaveLength(
          basicFunctionalityEnabled ? 1 : 0,
        );
      },
    );
  });
});
