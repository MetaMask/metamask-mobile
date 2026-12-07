import awaitingTransfer from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import credited from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/funding-contract/credited.json';
import needsReview from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/funding-contract/needs-review.json';
import openDeposits from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/funding-contract/open-deposits.json';
import transferReported from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/funding-contract/transfer-reported.json';
import missingQuote from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/portfolio-contract/missing-quote.json';
import multiPageHoldings from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/portfolio-contract/multi-page-holdings.json';
import sellBuyAndSettlement from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/portfolio-contract/sell-buy-and-settlement.json';
import {
  CANARY,
  PRIVACY_CANARIES,
  findCanaries,
  runtimeCanary,
} from './privacyCanaries';

const formsFound = (text: string, canary: string) =>
  findCanaries(text)
    .filter((match) => match.canary === canary)
    .map((match) => match.form);

const PREDICT_FIXTURES = [
  awaitingTransfer,
  credited,
  needsReview,
  openDeposits,
  transferReported,
  missingQuote,
  multiPageHoldings,
  sellBuyAndSettlement,
];

describe('Predict privacy canaries', () => {
  it.each(PRIVACY_CANARIES.map((canary) => [canary.id, canary.value]))(
    'detects the %s canary value',
    (id, value) => {
      expect(findCanaries(`prefix ${value} suffix`)).toEqual(
        expect.arrayContaining([expect.objectContaining({ canary: id })]),
      );
    },
  );

  it.each([
    ['z***@example.com'],
    ['ze*****y@example.com'],
    ['z•••••@example.com'],
    ['z...y@example.com'],
    ['z***@e***.com'],
  ])('names the masked email form in %s', (text) => {
    expect(formsFound(text, 'email')).toEqual(['masked-email']);
  });

  it.each([
    ['(•••) •••-0147', 'last-four-masked'],
    ['***-***-0147', 'last-four-masked'],
    ['XXX-XXX-0147', 'last-four-masked'],
    ['+1 ••• ••• 0147', 'last-four-masked'],
    ['ending in 0147', 'last-four-phrase'],
    ['last four: 0147', 'last-four-phrase'],
    ['{"phoneLastFour":"0147"}', 'last-four-value'],
    ['0147', 'last-four-value'],
  ])('names the phone last-four form in %s', (text, form) => {
    expect(formsFound(text, 'phone')).toContain(form);
    expect(formsFound(text, 'phone')).not.toContain('full');
  });

  it.each([
    ['(202) 555-0147'],
    ['202.555.0147'],
    ['+12025550147'],
    ['2025550147'],
  ])('names the full phone form in %s', (text) => {
    expect(formsFound(text, 'phone')).toContain('full');
  });

  it('finds a token inside a base64url envelope at any alignment', () => {
    ['', 'x', 'xy'].forEach((pad) => {
      const envelope = Buffer.from(
        JSON.stringify({ pad, a2t: CANARY.accessToken }),
      ).toString('base64url');

      expect(formsFound(envelope, 'access-token')).toContain('base64');
    });
  });

  it('finds a partial token and a shortened wallet address', () => {
    const text = `token ${CANARY.loginToken.slice(0, 16)}… to ${CANARY.selectedWallet.slice(0, 6)}...${CANARY.selectedWallet.slice(-4)}`;

    expect(formsFound(text, 'login-token')).toEqual(['head']);
    expect(formsFound(text, 'selected-wallet')).toEqual(['shortened']);
  });

  it('finds a checksummed or unprefixed address and a URL-encoded email', () => {
    const text = `${CANARY.depositAddress.slice(2).toUpperCase()} ?email=${encodeURIComponent(CANARY.email)}`;

    expect(formsFound(text, 'deposit-address')).toEqual(['full']);
    expect(formsFound(text, 'email')).toContain('url-encoded');
  });

  it('does not mistake a hex value or a longer number for a canary', () => {
    const text =
      '0x0147ab 17319045 2864510 amount 0.0147 chainId 84532 0xfeedface';

    expect(findCanaries(text)).toEqual([]);
  });

  it('stays quiet on the Predict contract fixtures', () => {
    PREDICT_FIXTURES.forEach((fixture) =>
      expect(findCanaries(JSON.stringify(fixture))).toEqual([]),
    );
  });

  it('builds a canary for a value only known at run time', () => {
    const canary = runtimeCanary(
      'device-key',
      'secret',
      'R8yZ0q4pWlS2vN7cXe1bTg9hJk3mUo5aDf6iLr8sQw0',
    );

    expect(findCanaries('secretKey=R8yZ0q4pWlS2vN7cXe1b', [canary])).toEqual([
      expect.objectContaining({ canary: 'device-key', form: 'head' }),
    ]);
  });
});
