import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { PackArt } from '#app/components/UI/Collectibles/components/PackArt';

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

    render(<PackArt code={code} openedCount={1234} />);

    expect(screen.getByText('1,234')).toBeOnTheScreen();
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
