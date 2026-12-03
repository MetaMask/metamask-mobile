import { getPackPartnerCardUrl } from './getPackPartnerCardUrl';

jest.mock('../constants/environment', () => ({
  PACK_PARTNER_WEBSITE_URL: 'https://pack-partner.invalid',
}));

describe('getPackPartnerCardUrl', () => {
  it('uses the API native identifier without decoding a public card ID', () => {
    const externalId = 'native/asset';

    const url = getPackPartnerCardUrl(externalId);

    expect(url).toBe(
      'https://pack-partner.invalid/assets/solana/native%2Fasset',
    );
  });

  it('does not build a link before the card is loaded', () => {
    const url = getPackPartnerCardUrl(undefined);

    expect(url).toBeUndefined();
  });
});
