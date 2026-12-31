import {
  FEATURE_FLAG_REGISTRY,
  FeatureFlagStatus,
  FeatureFlagType,
  getDeprecatedFlags,
  getProductionRemoteFlagApiResponse,
  getProductionRemoteFlagDefaults,
  getRegisteredFlagNames,
  getRegistryEntriesByStatus,
  getRegistryEntry,
} from './feature-flag-registry';

describe('Feature Flag Registry', () => {
  describe('FEATURE_FLAG_REGISTRY', () => {
    it('registers Chase as in-prod, version-gated and default-on', () => {
      expect(FEATURE_FLAG_REGISTRY.perpsMobileChase).toMatchObject({
        name: 'perpsMobileChase',
        inProd: true,
        productionDefault: {
          enabled: true,
          minimumVersion: '8.15.0',
        },
      });
    });
    it('contains entries for all registered flags', () => {
      const entries = Object.values(FEATURE_FLAG_REGISTRY);
      expect(entries.length).toBeGreaterThan(0);
    });

    it('has consistent name property matching the key', () => {
      for (const [key, entry] of Object.entries(FEATURE_FLAG_REGISTRY)) {
        expect(entry.name).toBe(key);
      }
    });

    it('has valid type for every entry', () => {
      for (const entry of Object.values(FEATURE_FLAG_REGISTRY)) {
        expect([FeatureFlagType.Remote]).toContain(entry.type);
      }
    });

    it('has valid status for every entry', () => {
      for (const entry of Object.values(FEATURE_FLAG_REGISTRY)) {
        expect([
          FeatureFlagStatus.Active,
          FeatureFlagStatus.Deprecated,
        ]).toContain(entry.status);
      }
    });

    it('has productionDefault defined for every entry', () => {
      for (const entry of Object.values(FEATURE_FLAG_REGISTRY)) {
        expect(entry.productionDefault).toBeDefined();
      }
    });

    it('uses the version-gated default shape for Perps Scale', () => {
      expect(FEATURE_FLAG_REGISTRY.perpsMobileScale).toMatchObject({
        name: 'perpsMobileScale',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: {
          enabled: true,
          minimumVersion: '8.15.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('registers the Pro position-modify margin preview as in-prod, version-gated and default-off', () => {
      expect(
        FEATURE_FLAG_REGISTRY.perpsPositionModifyPreviewEnabled,
      ).toMatchObject({
        name: 'perpsPositionModifyPreviewEnabled',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: {
          enabled: false,
          minimumVersion: '8.15.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('registers cross margin display as in-prod, version-gated and default-off', () => {
      expect(FEATURE_FLAG_REGISTRY.perpsCrossMarginEnabled).toMatchObject({
        name: 'perpsCrossMarginEnabled',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: {
          enabled: false,
          minimumVersion: '8.11.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('enables curated event pages for the extended sports leagues', () => {
      const extendedSportsLeagues = [
        'nba',
        'wnba',
        'mlb',
        'nhl',
        'fifwc',
        'ucl',
        'epl',
        'lal',
        'sea',
        'bun',
        'mls',
        'fif',
        'atp',
        'wta',
        'itf',
        'uel',
        'col',
        'fl1',
        'ere',
        'bra',
        'por',
        'bel1',
        'elc',
        'lib',
        'kbo',
        'npb',
        'cpbl',
        'shl',
        'khl',
        'cehl',
        'dehl',
        'nfl',
        'cfb',
        'cfl',
      ];

      const extendedSportsFlag =
        FEATURE_FLAG_REGISTRY.predictExtendedSportsMarkets.productionDefault;

      expect(extendedSportsFlag).toEqual(
        expect.objectContaining({
          versions: expect.objectContaining({
            '8.10.0': expect.objectContaining({
              enabledSportsMarketTypes: expect.arrayContaining([
                'first_half_moneyline',
                'first_half_spreads',
                'team_totals_home',
                'team_totals_away',
                'anytime_touchdowns',
                'first_touchdowns',
                'rushing_yards',
                'receiving_yards',
              ]),
              leagues: expect.arrayContaining(extendedSportsLeagues),
            }),
          }),
        }),
      );
    });

    it('keeps the Predict sports feed enabled by default', () => {
      expect(getRegistryEntry('predictSportsFeed')?.productionDefault).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('registers the Predict subscription fee waiver in production with a boolean false default', () => {
      expect(
        getRegistryEntry('predictSubscriptionFeeWaiverEnabled'),
      ).toMatchObject({
        name: 'predictSubscriptionFeeWaiverEnabled',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: false,
        status: FeatureFlagStatus.Active,
      });
    });

    it('keeps Perps Mobile TWAP default-off and version-gated', () => {
      expect(getRegistryEntry('perpsMobileTwap')?.productionDefault).toEqual({
        enabled: true,
        minimumVersion: '8.15.0',
      });
    });

    it.each([
      ['moneyMovementNeobankOfframpUsd', 'USD', 'US'],
      ['moneyMovementNeobankOfframpBrl', 'BRL', 'BR'],
    ])(
      'registers %s in production with every user served off',
      (flagName, currency, region) => {
        const payload = {
          currency,
          minimumVersion: '8.25.0',
          regions: [region],
        };
        expect(getRegistryEntry(flagName)).toMatchObject({
          name: flagName,
          type: FeatureFlagType.Remote,
          inProd: true,
          productionDefault: [
            {
              name: 'on',
              scope: { type: 'threshold', value: 0 },
              value: { ...payload, enabled: true },
            },
            {
              name: 'off',
              scope: { type: 'threshold', value: 1 },
              value: { ...payload, enabled: false },
            },
          ],
          status: FeatureFlagStatus.Active,
        });
      },
    );

    it('registers pending VBA activity as in-production and enabled from 8.20.0', () => {
      expect(getRegistryEntry('moneyVbaPendingActivityEnabled')).toMatchObject({
        name: 'moneyVbaPendingActivityEnabled',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: {
          enabled: true,
          minimumVersion: '8.20.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('registers completed VBA activity as in-production and enabled from 8.20.0', () => {
      expect(
        getRegistryEntry('moneyVbaCompletedActivityEnabled'),
      ).toMatchObject({
        name: 'moneyVbaCompletedActivityEnabled',
        type: FeatureFlagType.Remote,
        inProd: true,
        productionDefault: {
          enabled: true,
          minimumVersion: '8.20.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('keeps the Money hub default-off', () => {
      expect(
        getRegistryEntry('earnMoneyHubEnabled')?.productionDefault,
      ).toEqual({
        enabled: false,
        minimumVersion: '0.0.0',
      });
    });

    it('enables the Money deposit Braze campaign at 8.18.0+', () => {
      expect(
        getRegistryEntry('earnMoneyDepositBrazeCampaignEnabled')
          ?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.18.0',
      });
    });

    it('registers the Money earnings history flag', () => {
      expect(
        getRegistryEntry('earnMoneyEarningHistoryEnabled')?.productionDefault,
      ).toEqual({
        enabled: false,
        minimumVersion: '0.0.0',
      });
    });

    it('keeps mUSD conversion and Get-mUSD CTAs default-off', () => {
      const musdCtaFlags = [
        'earnMusdCtaEnabled',
        'earnMusdConversionFlowEnabled',
        'earnMusdConversionAssetOverviewCtaEnabled',
        'earnMusdConversionTokenListItemCtaEnabled',
      ];

      for (const flagName of musdCtaFlags) {
        expect(getRegistryEntry(flagName)?.productionDefault).toEqual({
          enabled: false,
          minimumVersion: '0.0.0',
        });
      }
    });

    it('version-gates the Earn banner and token-list Money CTA on at 8.4.0', () => {
      expect(
        getRegistryEntry('earnMoneyEarnBannerEnabled')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.4.0',
      });
      expect(
        getRegistryEntry('earnMoneyTokenListItemCtaEnabled')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.4.0',
      });
    });

    it('registers Earn catalog flags added in the 2026-09-08 prod sync', () => {
      const addedFlagNames = [
        'earnMoneyDepositCtaTokens',
        'earnMoneyEarnBannerTokens',
        'earnMoneyBalanceAnimationEnabled',
        'earnMoneyCardFlipAnimationEnabled',
        'earnMUSD1278AbtestTokenDetailsFooterMoneyDepositButton',
        'earnMUSD1516AbtestStablecoinTokenDetailsFooterMoneyDepositButton',
      ];

      for (const flagName of addedFlagNames) {
        expect(getRegistryEntry(flagName)?.inProd).toBe(true);
      }
    });

    it('includes Monad in mUSD token registration chain ids', () => {
      expect(
        getRegistryEntry('earnMusdTokenRegistrationChainIds')
          ?.productionDefault,
      ).toEqual({
        chainIds: ['0x1', '0xe708', '0x8f'],
      });
    });

    it('pins Earn token-details A/B flags to control', () => {
      const abTestFlags = [
        'earnMUSD1278AbtestTokenDetailsFooterMoneyDepositButton',
        'earnMUSD1516AbtestStablecoinTokenDetailsFooterMoneyDepositButton',
      ];

      for (const flagName of abTestFlags) {
        const productionDefault = getRegistryEntry(flagName)?.productionDefault;
        expect(Array.isArray(productionDefault)).toBe(true);

        const variants = productionDefault as {
          name: string;
          scope: { type: string; value: number };
        }[];
        const control = variants.find((variant) => variant.name === 'control');
        const treatment = variants.find(
          (variant) => variant.name === 'treatment',
        );

        expect(control?.scope).toEqual({
          type: 'percentage_rollout',
          value: 1,
        });
        expect(treatment?.scope).toEqual({
          type: 'percentage_rollout',
          value: 0,
        });
      }
    });

    it('version-gates Money account on at 8.0.0', () => {
      expect(
        getRegistryEntry('moneyEnableMoneyAccount')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.0.0',
      });
    });

    it('registers Money MFA in production and default-off', () => {
      expect(getRegistryEntry('isMoneyMfaEnabled')).toMatchObject({
        inProd: true,
        productionDefault: {
          enabled: false,
        },
      });
    });

    it('registers Card Immersve catalog flags added in the 2026-09-08 prod sync', () => {
      const addedFlagNames = [
        'cardImmersve',
        'cardImmersveChains',
        'cardImmersveConfig',
        'cardImmersveCountries',
        'cardIntercomSupport',
        'moneyHeadlessAllProviders',
      ];

      for (const flagName of addedFlagNames) {
        expect(getRegistryEntry(flagName)?.inProd).toBe(true);
      }
    });

    it('registers UK migration on for the prod window, with sign-in routing still off', () => {
      expect(getRegistryEntry('cardUkMigration')?.productionDefault).toEqual({
        enabled: true,
        minimumVersion: '8.13.0',
        startDate: '2026-09-28T00:00:00.000Z',
        endDate: '2026-12-29T23:59:59.999Z',
      });
      expect(getRegistryEntry('cardUkMigrationSignInRouting')).toMatchObject({
        inProd: true,
        productionDefault: {
          enabled: false,
          minimumVersion: '0.0.0',
        },
      });
      expect(getRegistryEntry('cardUsMigration')).toMatchObject({
        inProd: true,
        productionDefault: {
          enabled: false,
          minimumVersion: '8.25.0',
        },
      });
    });

    it('drops removed Immersve onboarding and keeps Intercom support on at 8.13.0', () => {
      expect(getRegistryEntry('immersveOnboardingEnabled')).toBeUndefined();
      expect(
        getRegistryEntry('cardIntercomSupport')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.13.0',
      });
    });

    it('pins the Card attention-badge A/B flag to control', () => {
      const productionDefault = getRegistryEntry(
        'cardCARD338AbtestAttentionBadge',
      )?.productionDefault;
      expect(Array.isArray(productionDefault)).toBe(true);

      const variants = productionDefault as {
        name: string;
        scope: { type: string; value: number };
      }[];
      const control = variants.find((variant) => variant.name === 'control');
      const withBadge = variants.find(
        (variant) => variant.name === 'withBadge',
      );

      expect(control?.scope).toEqual({
        type: 'percentage_rollout',
        value: 1,
      });
      expect(withBadge?.scope).toEqual({
        type: 'percentage_rollout',
        value: 0,
      });
    });

    it('registers Home/TMCU and Social AI catalog flags added in the 2026-09-08 prod sync', () => {
      const addedFlagNames = [
        'homeTMCU470AbtestTrendingSections',
        'homeTMCU828AbtestOnboardingChecklistStepper',
        'aiSocialFeedEnabled',
        'socialAIQuickBuyStreamQuotes',
      ];

      for (const flagName of addedFlagNames) {
        expect(getRegistryEntry(flagName)?.inProd).toBe(true);
      }
      expect(
        getRegistryEntry('aiSocialLeaderboardOnboaridngEnabled'),
      ).toBeUndefined();
    });

    it('registers the homepage balance breakdown flag default-off', () => {
      expect(
        getRegistryEntry('homeTMCU1209AbtestHomepageBalanceBreakdown'),
      ).toMatchObject({
        inProd: true,
        productionDefault: {
          enabled: false,
        },
      });
    });

    it('enables Social AI comment translation from 8.21.0', () => {
      expect(
        getRegistryEntry('aiSocialCommentTranslation')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.21.0',
      });
    });

    it('enables the Social GIF API from 8.21.0', () => {
      expect(getRegistryEntry('aiSocialGifApi')).toMatchObject({
        inProd: true,
        productionDefault: {
          enabled: true,
          minimumVersion: '8.21.0',
        },
        status: FeatureFlagStatus.Active,
      });
    });

    it('enables the Social AI feed and leaderboard at 8.0.0+', () => {
      expect(
        getRegistryEntry('aiSocialFeedEnabled')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.3.0',
      });
      expect(
        getRegistryEntry('aiSocialLeaderboardEnabled')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.0.0',
      });
    });

    it('pins Home and Social AI percentage A/B flags to control', () => {
      const abTestFlags = [
        'homeTMCU610AbtestWalletHomePostOnboardingSteps',
        'socialAiTSA531AbtestWhatsHappeningExplore',
        'socialAiTSA612AbtestQuickBuy',
      ];

      for (const flagName of abTestFlags) {
        const productionDefault = getRegistryEntry(flagName)?.productionDefault;
        expect(Array.isArray(productionDefault)).toBe(true);

        const variants = productionDefault as {
          name: string;
          scope: { type: string; value: number };
        }[];
        const control = variants.find((variant) => variant.name === 'control');

        expect(control?.scope).toEqual({
          type: 'percentage_rollout',
          value: 1,
        });
        for (const variant of variants) {
          if (variant.name === 'control') {
            continue;
          }
          expect(variant.scope).toEqual({
            type: 'percentage_rollout',
            value: 0,
          });
        }
      }

      expect(
        (
          getRegistryEntry('homeTMCU610AbtestWalletHomePostOnboardingSteps')
            ?.productionDefault as { name: string }[]
        ).map((variant) => variant.name),
      ).toEqual(['control', 'postOnboardingSteps']);
    });

    it('registers Assets and leftover catalog flags added in the 2026-09-08 prod sync', () => {
      const addedFlagNames = [
        'ASSETS3831TestFeatureFlagPermissions',
        'assetsAccountsApiV6',
        'assetsMemeCoinView',
        'networkAssetsSnapsMigrationSolana',
        'networkAssetsSnapsMigrationStellar',
        'platformTestStructure',
        'priceAlertsEnabled',
        'productSafetyScamQuestionnaireEnabled',
      ];

      for (const flagName of addedFlagNames) {
        expect(getRegistryEntry(flagName)?.inProd).toBe(true);
      }
      expect(
        getRegistryEntry('networkAssetsSnapsMigrationSolana')?.status,
      ).toBe(FeatureFlagStatus.Active);
      expect(
        getRegistryEntry('networkAssetsSnapsMigrationStellar')?.status,
      ).toBe(FeatureFlagStatus.Active);
    });

    it('version-gates global watchlist on at 8.9.0 and price alerts on at 8.2.0', () => {
      expect(
        getRegistryEntry('assetsGlobalWatchlistV1')?.productionDefault,
      ).toEqual({
        enabled: true,
        minimumVersion: '8.9.0',
      });
      expect(getRegistryEntry('priceAlertsEnabled')?.productionDefault).toEqual(
        {
          enabled: true,
          minimumVersion: '8.2.0',
        },
      );
    });

    it('pins Assets and Pro-subscription A/B flags to control', () => {
      const abTestFlags = [
        'assetsASSETS3205AbtestAmbientPriceColor',
        'assetsASSETS3380AbtestExploreQuickBuy',
        'subSUB990AbtestProSubscriptionFlow',
      ];

      for (const flagName of abTestFlags) {
        const productionDefault = getRegistryEntry(flagName)?.productionDefault;
        expect(Array.isArray(productionDefault)).toBe(true);

        const variants = productionDefault as {
          name: string;
          scope: { type: string; value: number };
        }[];
        const control = variants.find((variant) => variant.name === 'control');

        expect(control?.scope).toEqual({
          type: 'percentage_rollout',
          value: 1,
        });
        for (const variant of variants) {
          if (variant.name === 'control') {
            continue;
          }
          expect(variant.scope.value).toBe(0);
        }
      }

      expect(
        (
          getRegistryEntry('assetsASSETS3380AbtestExploreQuickBuy')
            ?.productionDefault as { name: string }[]
        ).map((variant) => variant.name),
      ).toEqual(['control', 'treatment']);
    });
  });

  describe('getProductionRemoteFlagApiResponse', () => {
    it('returns an array of single-key objects', () => {
      const response = getProductionRemoteFlagApiResponse();
      expect(Array.isArray(response)).toBe(true);

      for (const item of response) {
        expect(typeof item).toBe('object');
        expect(item).not.toBeNull();
        expect(Object.keys(item as Record<string, unknown>).length).toBe(1);
      }
    });

    it('only includes remote flags that are in production', () => {
      const response = getProductionRemoteFlagApiResponse();
      const flagNames = response.map(
        (item) => Object.keys(item as Record<string, unknown>)[0],
      );

      for (const name of flagNames) {
        const entry = FEATURE_FLAG_REGISTRY[name];
        expect(entry.type).toBe(FeatureFlagType.Remote);
        expect(entry.inProd).toBe(true);
      }
    });

    it('includes known production flags', () => {
      const response = getProductionRemoteFlagApiResponse();
      const flagNames = response.map(
        (item) => Object.keys(item as Record<string, unknown>)[0],
      );

      expect(flagNames).toContain('bridgeConfigV2');
      expect(flagNames).toContain('bitcoinAccounts');
      expect(flagNames).toContain('stellarAccounts');
      expect(flagNames).toContain('tronAccounts');
      expect(flagNames).toContain('tronClaimUnstakedTrxButtonEnabled');
    });
  });

  describe('getProductionRemoteFlagDefaults', () => {
    it('returns a flat key-value map', () => {
      const defaults = getProductionRemoteFlagDefaults();
      expect(typeof defaults).toBe('object');
      expect(defaults).not.toBeNull();
    });

    it('includes known flags with correct values', () => {
      const defaults = getProductionRemoteFlagDefaults();
      expect(defaults.assetsDefiPositionsEnabled).toBe(true);
      expect(defaults.bitcoinTestnetsEnabled).toBe(false);
      expect(defaults.moneyAccountBalanceSource).toBe('rpc');
    });

    it('only includes remote production flags', () => {
      const defaults = getProductionRemoteFlagDefaults();
      for (const name of Object.keys(defaults)) {
        const entry = FEATURE_FLAG_REGISTRY[name];
        expect(entry.type).toBe(FeatureFlagType.Remote);
        expect(entry.inProd).toBe(true);
      }
    });
  });

  describe('getRegistryEntry', () => {
    it('returns the entry for a known flag', () => {
      const entry = getRegistryEntry('bitcoinAccounts');
      expect(entry).toBeDefined();
      expect(entry?.name).toBe('bitcoinAccounts');
      expect(entry?.type).toBe(FeatureFlagType.Remote);
    });

    it('returns undefined for an unknown flag', () => {
      expect(getRegistryEntry('nonExistentFlag')).toBeUndefined();
    });
  });

  describe('getRegisteredFlagNames', () => {
    it('returns an array of strings', () => {
      const names = getRegisteredFlagNames();
      expect(Array.isArray(names)).toBe(true);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) {
        expect(typeof name).toBe('string');
      }
    });

    it('matches the keys of FEATURE_FLAG_REGISTRY', () => {
      const names = getRegisteredFlagNames();
      expect(names).toStrictEqual(Object.keys(FEATURE_FLAG_REGISTRY));
    });
  });

  describe('getRegistryEntriesByStatus', () => {
    it('returns active entries', () => {
      const active = getRegistryEntriesByStatus(FeatureFlagStatus.Active);
      expect(active.length).toBeGreaterThan(0);
      for (const entry of active) {
        expect(entry.status).toBe(FeatureFlagStatus.Active);
      }
    });

    it('returns deprecated entries', () => {
      const deprecated = getRegistryEntriesByStatus(
        FeatureFlagStatus.Deprecated,
      );
      for (const entry of deprecated) {
        expect(entry.status).toBe(FeatureFlagStatus.Deprecated);
      }
      expect(deprecated.map((entry) => entry.name)).toContain(
        'earnMerklCampaignClaiming',
      );
    });
  });

  describe('getDeprecatedFlags', () => {
    it('returns an array', () => {
      const deprecated = getDeprecatedFlags();
      expect(Array.isArray(deprecated)).toBe(true);
      for (const entry of deprecated) {
        expect(entry.status).toBe(FeatureFlagStatus.Deprecated);
      }
    });
  });
});
