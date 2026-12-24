import {
  findDisclaimerByKeyword,
  getIdosPrivacyNoticeUrl,
  groupDisclaimers,
  isListedIdosDocument,
} from './partnerDisclaimers';
import type { KycCatalogDisclaimerLink } from '../../hooks/useKycSessionDisclaimers';

const disclaimer = (id: string, key: string): KycCatalogDisclaimerLink => ({
  id,
  key,
  version: '1',
  title: key,
  url: `https://example.test/${key}`,
});

describe('groupDisclaimers', () => {
  it('splits the flattened catalog back into its two groups, in order', () => {
    const idosTerms = disclaimer('idOS:terms', 'idos-terms');
    const idosPrivacy = disclaimer('idOS:privacy', 'idos-privacy');
    const sumsubNotice = disclaimer('kycProvider:notice', 'sumsub-notice');

    expect(
      groupDisclaimers([idosTerms, sumsubNotice, idosPrivacy]),
    ).toStrictEqual({
      idos: [idosTerms, idosPrivacy],
      kycProvider: [sumsubNotice],
    });
  });

  it('returns empty groups for an empty catalog', () => {
    expect(groupDisclaimers([])).toStrictEqual({ idos: [], kycProvider: [] });
  });

  it('ignores documents from an unknown group', () => {
    expect(
      groupDisclaimers([disclaimer('vendor:terms', 'iron-terms')]),
    ).toStrictEqual({ idos: [], kycProvider: [] });
  });
});

describe('findDisclaimerByKeyword', () => {
  const idosTerms = disclaimer('idOS:terms', 'idos-terms-and-conditions');
  const idosPrivacy = disclaimer('idOS:privacy', 'idos-PRIVACY-policy');

  it('matches a document key case-insensitively', () => {
    expect(findDisclaimerByKeyword([idosTerms, idosPrivacy], 'privacy')).toBe(
      idosPrivacy,
    );
  });

  it('returns the first match when several keys contain the keyword', () => {
    const otherPrivacy = disclaimer('idOS:privacy-2', 'idos-privacy-notice');

    expect(
      findDisclaimerByKeyword([idosPrivacy, otherPrivacy], 'privacy'),
    ).toBe(idosPrivacy);
  });

  it('returns undefined when the backend renamed the key', () => {
    expect(findDisclaimerByKeyword([idosTerms], 'privacy')).toBeUndefined();
  });
});

const privacyNotices = [
  { ...disclaimer('idOS:notice', 'notice'), title: 'idOS Privacy Notice' },
  {
    ...disclaimer('idOS:IDOS_PRIVACY_NOTICE', 'IDOS_PRIVACY_NOTICE'),
    title: 'Notice',
  },
];

describe('getIdosPrivacyNoticeUrl', () => {
  const policy = disclaimer('idOS:policy', 'idos-privacy-policy');

  it.each(privacyNotices)(
    'links the catalog Notice for key $key and title $title',
    (notice) => {
      expect(getIdosPrivacyNoticeUrl([policy, notice])).toBe(notice.url);
    },
  );

  it('uses the published Notice instead of the Policy for a blank Notice URL', () => {
    const notice = {
      ...disclaimer('idOS:notice', 'idos-privacy-notice'),
      url: ' ',
    };

    expect(getIdosPrivacyNoticeUrl([policy, notice])).toBe(
      'https://www.idos.network/legal/privacy-notice',
    );
  });
});

describe('isListedIdosDocument', () => {
  it.each(privacyNotices)(
    'omits the inline Notice for key $key and title $title',
    (notice) => {
      expect(isListedIdosDocument(notice)).toBe(false);
    },
  );

  it('lists the privacy policy and the transparency document', () => {
    expect(
      isListedIdosDocument(disclaimer('idOS:privacy', 'idos-privacy-policy')),
    ).toBe(true);
    expect(
      isListedIdosDocument(
        disclaimer('idOS:transparency', 'idos-transparency-document'),
      ),
    ).toBe(true);
  });

  it('drops the end user agreement, the terms row, and the privacy notice', () => {
    expect(
      isListedIdosDocument(disclaimer('idOS:eua', 'idos-end-user-agreement')),
    ).toBe(false);
    expect(
      isListedIdosDocument(
        disclaimer('idOS:terms', 'idos-terms-and-conditions'),
      ),
    ).toBe(false);
    expect(
      isListedIdosDocument(disclaimer('idOS:notice', 'idos-privacy-notice')),
    ).toBe(false);
  });
});
