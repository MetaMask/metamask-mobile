import {
  classifyDnsAnswers,
  combineClassifications,
  isCloudflareAddress,
  isTeredoAddress,
} from './ipClassifier';

describe('ipClassifier', () => {
  describe('isCloudflareAddress', () => {
    it.each(['104.16.0.1', '104.18.32.47', '172.67.10.5', '162.159.140.1'])(
      'accepts the Cloudflare IPv4 address %s',
      (address) => {
        expect(isCloudflareAddress(address)).toBe(true);
      },
    );

    it.each(['2606:4700::6810:84e5', '2606:4700:3030::ac43:8a0b'])(
      'accepts the Cloudflare IPv6 address %s',
      (address) => {
        expect(isCloudflareAddress(address)).toBe(true);
      },
    );

    it('accepts an IPv4-mapped IPv6 address that maps into a Cloudflare range', () => {
      expect(isCloudflareAddress('::ffff:104.16.0.1')).toBe(true);
    });

    it.each([
      '8.8.8.8',
      '127.0.0.1',
      '0.0.0.0',
      '10.0.0.1',
      '104.15.255.255',
      '104.32.0.1',
      '::1',
      '::',
      '2001::1',
      '2001:db8::1',
      'not-an-ip',
      '',
      '999.1.1.1',
      '1.2.3',
    ])('rejects %p', (address) => {
      expect(isCloudflareAddress(address)).toBe(false);
    });
  });

  describe('isTeredoAddress', () => {
    it.each(['2001::', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '2001::1'])(
      'detects the Teredo address %s',
      (address) => {
        expect(isTeredoAddress(address)).toBe(true);
      },
    );

    it.each(['2001:db8::1', '2606:4700::1', '104.16.0.1', 'garbage'])(
      'does not flag %s',
      (address) => {
        expect(isTeredoAddress(address)).toBe(false);
      },
    );
  });

  describe('classifyDnsAnswers', () => {
    it('is clean when every answer is a Cloudflare address', () => {
      expect(
        classifyDnsAnswers({
          a: ['104.18.32.47', '172.67.10.5'],
          aaaa: ['2606:4700::6810:84e5'],
        }),
      ).toBe('clean');
    });

    it('is clean with only A records', () => {
      expect(classifyDnsAnswers({ a: ['104.18.32.47'], aaaa: [] })).toBe(
        'clean',
      );
    });

    it('is forged when any AAAA answer is a Teredo address', () => {
      expect(
        classifyDnsAnswers({ a: ['104.18.32.47'], aaaa: ['2001::'] }),
      ).toBe('forged');
    });

    it('is forged when an A answer is outside Cloudflare', () => {
      expect(classifyDnsAnswers({ a: ['31.13.64.1'], aaaa: [] })).toBe(
        'forged',
      );
    });

    it('is forged for a mix of clean and foreign answers', () => {
      expect(
        classifyDnsAnswers({ a: ['104.18.32.47', '8.8.8.8'], aaaa: [] }),
      ).toBe('forged');
    });

    it.each(['0.0.0.0', '127.0.0.1', '192.168.1.1'])(
      'is forged for the bogon answer %s',
      (address) => {
        expect(classifyDnsAnswers({ a: [address], aaaa: [] })).toBe('forged');
      },
    );

    it('is forged when an answer cannot be parsed', () => {
      expect(classifyDnsAnswers({ a: ['not-an-ip'], aaaa: [] })).toBe('forged');
    });

    it('is inconclusive when there are no answers', () => {
      expect(classifyDnsAnswers({ a: [], aaaa: [] })).toBe('inconclusive');
    });
  });

  describe('combineClassifications', () => {
    it('is forged when any name is forged', () => {
      expect(combineClassifications(['clean', 'forged'])).toBe('forged');
      expect(combineClassifications(['inconclusive', 'forged'])).toBe('forged');
    });

    it('is clean when one name is clean and the other lookup failed', () => {
      expect(combineClassifications(['clean', 'inconclusive'])).toBe('clean');
    });

    it('is clean when all names are clean', () => {
      expect(combineClassifications(['clean', 'clean'])).toBe('clean');
    });

    it('is inconclusive when no name could be judged', () => {
      expect(combineClassifications(['inconclusive', 'inconclusive'])).toBe(
        'inconclusive',
      );
      expect(combineClassifications([])).toBe('inconclusive');
    });
  });
});
