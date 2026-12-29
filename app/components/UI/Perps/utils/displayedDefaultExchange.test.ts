import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { displayedDefaultExchange } from './displayedDefaultExchange';

describe('displayedDefaultExchange', () => {
  it('keeps Hyperliquid when the user has not chosen an exchange', () => {
    expect(displayedDefaultExchange('lighter', false)).toBe(
      PROVIDER_CONFIG.DefaultProvider,
    );
  });

  it('keeps Hyperliquid when no default is saved', () => {
    expect(displayedDefaultExchange(null, true)).toBe(
      PROVIDER_CONFIG.DefaultProvider,
    );
  });

  it('shows the saved exchange once the user has chosen one', () => {
    expect(
      displayedDefaultExchange(PROVIDER_CONFIG.LighterProvider, true),
    ).toBe(PROVIDER_CONFIG.LighterProvider);
  });
});
