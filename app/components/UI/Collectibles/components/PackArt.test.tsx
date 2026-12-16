import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { trendingPackOpensThreshold } from '#app/components/UI/Collectibles/Collectibles.constants';
import { PackArt } from '#app/components/UI/Collectibles/components/PackArt';
import { FlameCounter } from '#app/components/UI/Collectibles/components/FlameCounter';
import CapsuleGlass from '#app/component-library/components-temp/CapsuleGlass';
import { strings } from '../../../../../locales/i18n';

const mockUseLiquidGlass = jest.fn();
jest.mock('#app/component-library/hooks/useLiquidGlass', () => ({
  useLiquidGlass: () => mockUseLiquidGlass(),
}));

const code = 'pack-1';

describe('PackArt', () => {
  beforeEach(() => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: false,
      glassColorScheme: 'dark',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialDark',
    });
  });

  it('shows the opens badge when liquid glass is enabled', () => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: true,
      glassColorScheme: 'dark',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialDark',
    });

    render(
      <PackArt
        code={code}
        badge={
          <CapsuleGlass testID="opens-badge">
            <FlameCounter
              compact
              value={1234}
              thresholds={[trendingPackOpensThreshold]}
              testID={collectiblesTestIds.flame(code)}
              accessibilityLabel={(formattedValue) =>
                strings('collectibles.home.opens', {
                  count: 1234,
                  formattedCount: formattedValue,
                })
              }
            />
          </CapsuleGlass>
        }
      />,
    );

    expect(screen.getByText('1,234')).toBeOnTheScreen();
    expect(screen.getByTestId('opens-badge')).toBeOnTheScreen();
    expect(mockUseLiquidGlass).toHaveBeenCalled();
  });

  it('renders without badge when none is provided', () => {
    render(<PackArt code={code} />);

    expect(
      screen.queryByTestId(collectiblesTestIds.flame(code)),
    ).not.toBeOnTheScreen();
  });

  it('shows the artwork fallback when there is no image', () => {
    render(<PackArt code={code} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsTileArtPlaceholder(code)),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(<PackArt code={code} imageUrl="https://example.com/pack.png" />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packsTileArt(code)),
      'error',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.packsTileArtPlaceholder(code)),
    ).toBeOnTheScreen();
  });
});
