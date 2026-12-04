import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { trendingPackOpensThreshold } from '#app/components/UI/Collectibles/Collectibles.constants';
import { PackArt } from '#app/components/UI/Collectibles/components/PackArt';
import { FlameCounter } from '#app/components/UI/Collectibles/components/FlameCounter';
import { strings } from '#app/locales/i18n';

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
        openedCount={1234}
        badge={
          <FlameCounter
            compact
            value={1234 / 100}
            display="1,234"
            thresholds={[trendingPackOpensThreshold]}
            testID={collectiblesTestIds.flame(code)}
            accessibilityLabel={(formattedValue) =>
              strings('collectibles.home.opens_trending', {
                count: 1234,
                formattedCount: formattedValue,
              })
            }
          />
        }
      />,
    );

    expect(screen.getByText('1,234')).toBeOnTheScreen();
  });

  it('renders without badge when none is provided', () => {
    render(<PackArt code={code} openedCount={1234} />);

    expect(
      screen.queryByTestId(collectiblesTestIds.flame(code)),
    ).not.toBeOnTheScreen();
  });

  it('shows the artwork fallback when there is no image', () => {
    render(<PackArt code={code} openedCount={1} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsTileArtPlaceholder(code)),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(
      <PackArt
        code={code}
        openedCount={1}
        imageUrl="https://example.com/pack.png"
      />,
    );

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packsTileArt(code)),
      'error',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.packsTileArtPlaceholder(code)),
    ).toBeOnTheScreen();
  });
});
