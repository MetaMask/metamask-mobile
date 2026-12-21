import {
  CANCEL_TYPES,
  CRYPTO_AUTH_METHODS,
  MoneyAccountFeature,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type MoneyAccountEntitlements,
  type PricingCryptoPaymentMethod,
  type PricingResponse,
  type Subscription,
  type VaultTokenPaymentInfo,
} from '@metamask/subscription-controller';
import type { Hex } from '@metamask/byte-utils';
import type { RootState } from '../reducers';
import {
  isMoneyAccountPlusFreeTrial,
  selectDisplayedMoneyAccountPlusSubscription,
  selectHasAnyMoneyAccountPlusEntitlement,
  selectHasExistingMoneyAccountPlusSubscription,
  selectHasMoneyAccountPremiumApyEntitlement,
  selectHasMoneyAccountPlusMembership,
  selectIsMoneyAccountPlusSubscriber,
  selectIsMoneyAccountPlusTrialing,
  selectIsMoneyAccountPlusAnnual,
  selectLastSelectedPaymentMethodByProduct,
  selectLastSubscriptionByProduct,
  selectMoneyAccountPlusSubscription,
  selectSubscriptionBenefits,
  selectSubscriptionByProduct,
  selectSubscriptionControllerState,
  selectSubscriptionPricing,
  selectSubscriptions,
  selectTrialedSubscriptionProducts,
  selectMoneyAccountPlusRefund,
} from './subscriptionController';
const SHIELD_ADDRESS = '0x1111111111111111111111111111111111111111' as Hex;
const VAULT_TOKEN_ADDRESS = '0xb4563bcd3b7764ccbf497f515585f70b6c3ea5ae' as Hex;
const ACCOUNTANT_ADDRESS = '0xc7f1b2228fbf28451c7bf791c4f610111f0f32cb' as Hex;
const PAYMENT_ADDRESS = '0x2222222222222222222222222222222222222222' as Hex;
const DELEGATE_ADDRESS = '0x3333333333333333333333333333333333333333' as Hex;

const createProduct = (
  name: (typeof PRODUCT_TYPES)[keyof typeof PRODUCT_TYPES],
) => ({
  name,
  currency: 'usd' as const,
  unitAmount: 800,
  unitDecimals: 2,
});

const createSubscription = (
  overrides: Partial<Subscription> & Pick<Subscription, 'id' | 'products'>,
): Subscription => ({
  currentPeriodStart: '2026-01-01T00:00:00.000Z',
  currentPeriodEnd: '2026-02-01T00:00:00.000Z',
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.month,
  paymentMethod: {
    type: PAYMENT_TYPES.byCard,
    card: {
      brand: 'visa',
      displayBrand: 'visa',
      last4: '4242',
    },
  },
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
  isEligibleForSupport: true,
  ...overrides,
});

const PRICING_FIXTURE: PricingResponse = {
  products: [
    {
      name: PRODUCT_TYPES.SHIELD,
      prices: [
        {
          interval: RECURRING_INTERVALS.month,
          unitAmount: 800,
          unitDecimals: 2,
          currency: 'usd',
          trialPeriodDays: 14,
          minBillingCycles: 12,
          minBillingCyclesForBalance: 1,
        },
      ],
    },
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      prices: [
        {
          interval: RECURRING_INTERVALS.month,
          unitAmount: 500,
          unitDecimals: 2,
          currency: 'usd',
          trialPeriodDays: 0,
          minBillingCycles: 1,
          minBillingCyclesForBalance: 1,
        },
      ],
    },
  ],
  paymentMethods: [
    {
      type: PAYMENT_TYPES.byCard,
      products: [PRODUCT_TYPES.SHIELD, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS],
    },
    {
      type: PAYMENT_TYPES.byCrypto,
      cryptoAuthMethod: CRYPTO_AUTH_METHODS.ERC20_APPROVAL,
      products: [PRODUCT_TYPES.SHIELD],
      chains: [
        {
          chainId: '0x1',
          paymentAddress: PAYMENT_ADDRESS,
          tokens: [
            {
              symbol: 'USDC',
              address: SHIELD_ADDRESS,
              decimals: 6,
              conversionRate: { usd: '1.0' },
            },
          ],
        },
      ],
    },
    {
      type: PAYMENT_TYPES.byCrypto,
      cryptoAuthMethod: CRYPTO_AUTH_METHODS.DELEGATION,
      products: [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS],
      chains: [
        {
          chainId: '0x8f',
          paymentAddress: PAYMENT_ADDRESS,
          delegateAddress: DELEGATE_ADDRESS,
          tokens: [
            {
              symbol: 'veda',
              address: VAULT_TOKEN_ADDRESS,
              decimals: 6,
              accountantAddress: ACCOUNTANT_ADDRESS,
            },
          ],
        },
      ],
    },
  ],
};

const createState = (
  subscriptionControllerState?: RootState['engine']['backgroundState']['SubscriptionController'],
): RootState =>
  ({
    engine: {
      backgroundState: subscriptionControllerState
        ? { SubscriptionController: subscriptionControllerState }
        : {},
    },
  }) as RootState;

describe('subscriptionController selectors', () => {
  describe('selectSubscriptionControllerState', () => {
    it('returns undefined when the controller is absent', () => {
      expect(selectSubscriptionControllerState(createState())).toBeUndefined();
    });

    it('returns controller state when present', () => {
      const subscriptionControllerState = {
        subscriptions: [],
        trialedProducts: [],
      };

      expect(
        selectSubscriptionControllerState(
          createState(subscriptionControllerState),
        ),
      ).toBe(subscriptionControllerState);
    });
  });

  describe('selectSubscriptions', () => {
    it('returns subscriptions from controller state', () => {
      const shieldSubscription = createSubscription({
        id: 'sub-shield',
        products: [createProduct(PRODUCT_TYPES.SHIELD)],
      });

      const result = selectSubscriptions(
        createState({
          subscriptions: [shieldSubscription],
          trialedProducts: [],
        }),
      );

      expect(result).toEqual([shieldSubscription]);
    });

    it('returns a stable empty array when controller state is absent', () => {
      const first = selectSubscriptions(createState());
      const second = selectSubscriptions(createState());

      expect(first).toEqual([]);
      expect(first).toBe(second);
    });
  });

  describe('selectTrialedSubscriptionProducts', () => {
    it('returns trialed products from controller state', () => {
      const result = selectTrialedSubscriptionProducts(
        createState({
          subscriptions: [],
          trialedProducts: [PRODUCT_TYPES.SHIELD],
        }),
      );

      expect(result).toEqual([PRODUCT_TYPES.SHIELD]);
    });

    it('returns a stable empty array when controller state is absent', () => {
      const first = selectTrialedSubscriptionProducts(createState());
      const second = selectTrialedSubscriptionProducts(createState());

      expect(first).toEqual([]);
      expect(first).toBe(second);
    });
  });

  describe('selectSubscriptionPricing', () => {
    it('returns v8 pricing unchanged', () => {
      const result = selectSubscriptionPricing(
        createState({
          subscriptions: [],
          trialedProducts: [],
          pricing: PRICING_FIXTURE,
        }),
      );

      expect(result).toBe(PRICING_FIXTURE);
    });

    it('returns undefined when pricing is absent', () => {
      const result = selectSubscriptionPricing(
        createState({
          subscriptions: [],
          trialedProducts: [],
        }),
      );

      expect(result).toBeUndefined();
    });

    it('narrows card and crypto payment methods and vault tokens with missing conversion rates', () => {
      const pricing = selectSubscriptionPricing(
        createState({
          subscriptions: [],
          trialedProducts: [],
          pricing: PRICING_FIXTURE,
        }),
      );

      const cardMethod = pricing?.paymentMethods.find(
        (method) => method.type === PAYMENT_TYPES.byCard,
      );
      const cryptoMethod = pricing?.paymentMethods.find(
        (method): method is PricingCryptoPaymentMethod =>
          method.type === PAYMENT_TYPES.byCrypto &&
          method.cryptoAuthMethod === CRYPTO_AUTH_METHODS.DELEGATION,
      );
      const vaultToken = cryptoMethod?.chains?.[0]?.tokens.find(
        (token): token is VaultTokenPaymentInfo => 'accountantAddress' in token,
      );

      expect(cardMethod?.type).toBe(PAYMENT_TYPES.byCard);
      expect(cryptoMethod?.chains?.[0]?.delegateAddress).toBe(DELEGATE_ADDRESS);
      expect(vaultToken?.accountantAddress).toBe(ACCOUNTANT_ADDRESS);
      expect(vaultToken?.conversionRate).toBeUndefined();
    });
  });

  describe('selectIsMoneyAccountPlusSubscriber', () => {
    it.each([
      SUBSCRIPTION_STATUSES.active,
      SUBSCRIPTION_STATUSES.trialing,
      SUBSCRIPTION_STATUSES.provisional,
    ])(
      'treats a %s Money Account Plus subscription as subscribed',
      (status) => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-money-account-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              status,
            }),
          ],
          trialedProducts: [],
        });

        expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(true);
      },
    );

    it('stays subscribed for a subscription cancelled at period end', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status: SUBSCRIPTION_STATUSES.active,
            cancelAtPeriodEnd: true,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(true);
    });

    it.each([
      SUBSCRIPTION_STATUSES.canceled,
      SUBSCRIPTION_STATUSES.pastDue,
      SUBSCRIPTION_STATUSES.unpaid,
      SUBSCRIPTION_STATUSES.paused,
      SUBSCRIPTION_STATUSES.incomplete,
      SUBSCRIPTION_STATUSES.incompleteExpired,
    ])('does not treat a %s subscription as subscribed', (status) => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(false);
    });

    it('matches Money Account Plus within a multi-product subscription', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-multi',
            products: [
              createProduct(PRODUCT_TYPES.SHIELD),
              createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
            ],
          }),
        ],
        trialedProducts: [],
      });

      expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(true);
    });

    it('ignores an active subscription for another product', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-shield',
            products: [createProduct(PRODUCT_TYPES.SHIELD)],
          }),
        ],
        trialedProducts: [],
      });

      expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(false);
    });

    it('returns false when there are no subscriptions', () => {
      const state = createState({ subscriptions: [], trialedProducts: [] });

      expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(false);
    });

    it('returns false when the controller slice is absent', () => {
      expect(selectIsMoneyAccountPlusSubscriber(createState())).toBe(false);
    });
  });

  describe('selectHasMoneyAccountPlusMembership', () => {
    it.each([
      SUBSCRIPTION_STATUSES.active,
      SUBSCRIPTION_STATUSES.trialing,
      SUBSCRIPTION_STATUSES.provisional,
      SUBSCRIPTION_STATUSES.pastDue,
      SUBSCRIPTION_STATUSES.paused,
      SUBSCRIPTION_STATUSES.awaitingFunds,
      SUBSCRIPTION_STATUSES.unpaid,
    ])('opens Pro Hub for a %s Money Account Plus subscription', (status) => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasMoneyAccountPlusMembership(state)).toBe(true);
    });

    it.each([
      SUBSCRIPTION_STATUSES.canceled,
      SUBSCRIPTION_STATUSES.incomplete,
      SUBSCRIPTION_STATUSES.incompleteExpired,
    ])('keeps a %s subscription on Benefits', (status) => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasMoneyAccountPlusMembership(state)).toBe(false);
    });

    it('ignores a past-due subscription for another product', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-shield',
            products: [createProduct(PRODUCT_TYPES.SHIELD)],
            status: SUBSCRIPTION_STATUSES.pastDue,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasMoneyAccountPlusMembership(state)).toBe(false);
    });

    it('returns false when the controller slice is absent', () => {
      expect(selectHasMoneyAccountPlusMembership(createState())).toBe(false);
    });
  });

  describe('selectHasExistingMoneyAccountPlusSubscription', () => {
    it.each([
      SUBSCRIPTION_STATUSES.active,
      SUBSCRIPTION_STATUSES.trialing,
      SUBSCRIPTION_STATUSES.provisional,
      SUBSCRIPTION_STATUSES.paused,
    ])('treats a %s Money Account Plus subscription as existing', (status) => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasExistingMoneyAccountPlusSubscription(state)).toBe(true);
    });

    it.each([
      SUBSCRIPTION_STATUSES.canceled,
      SUBSCRIPTION_STATUSES.pastDue,
      SUBSCRIPTION_STATUSES.unpaid,
      SUBSCRIPTION_STATUSES.incomplete,
      SUBSCRIPTION_STATUSES.incompleteExpired,
    ])('does not treat a %s subscription as existing', (status) => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-money-account-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
            status,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasExistingMoneyAccountPlusSubscription(state)).toBe(false);
    });

    it('ignores a paused subscription for another product', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-shield',
            products: [createProduct(PRODUCT_TYPES.SHIELD)],
            status: SUBSCRIPTION_STATUSES.paused,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectHasExistingMoneyAccountPlusSubscription(state)).toBe(false);
    });

    it('returns false when the controller slice is absent', () => {
      expect(selectHasExistingMoneyAccountPlusSubscription(createState())).toBe(
        false,
      );
    });
  });

  describe('selectSubscriptionByProduct', () => {
    it('selects Shield and Money Account Plus independently from separate subscriptions', () => {
      const shieldSubscription = createSubscription({
        id: 'sub-shield',
        products: [createProduct(PRODUCT_TYPES.SHIELD)],
      });
      const moneyAccountPlusSubscription = createSubscription({
        id: 'sub-money-account-plus',
        products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
      });
      const state = createState({
        subscriptions: [shieldSubscription, moneyAccountPlusSubscription],
        trialedProducts: [],
      });

      expect(selectSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD)).toEqual(
        shieldSubscription,
      );
      expect(
        selectSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
      ).toEqual(moneyAccountPlusSubscription);
    });

    it('matches a multi-product subscription through subscription.products', () => {
      const multiProductSubscription = createSubscription({
        id: 'sub-multi',
        products: [
          createProduct(PRODUCT_TYPES.SHIELD),
          createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
        ],
      });
      const state = createState({
        subscriptions: [multiProductSubscription],
        trialedProducts: [],
      });

      expect(selectSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD)).toEqual(
        multiProductSubscription,
      );
      expect(
        selectSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
      ).toEqual(multiProductSubscription);
    });

    it('returns undefined when no subscription contains the product', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-shield',
            products: [createProduct(PRODUCT_TYPES.SHIELD)],
          }),
        ],
        trialedProducts: [],
      });

      expect(
        selectSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
      ).toBeUndefined();
    });
  });

  describe('selectLastSubscriptionByProduct', () => {
    it('returns lastSubscription when it contains the requested product', () => {
      const lastSubscription = createSubscription({
        id: 'last-multi',
        products: [
          createProduct(PRODUCT_TYPES.SHIELD),
          createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
        ],
      });
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
        lastSubscription,
      });

      expect(
        selectLastSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD),
      ).toEqual(lastSubscription);
      expect(
        selectLastSubscriptionByProduct(
          state,
          PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        ),
      ).toEqual(lastSubscription);
    });

    it('returns undefined when lastSubscription is absent', () => {
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
      });

      expect(
        selectLastSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD),
      ).toBeUndefined();
    });

    it('returns undefined when the controller is absent', () => {
      expect(
        selectLastSubscriptionByProduct(createState(), PRODUCT_TYPES.SHIELD),
      ).toBeUndefined();
    });

    it('returns undefined when lastSubscription does not contain the product', () => {
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
        lastSubscription: createSubscription({
          id: 'last-shield',
          products: [createProduct(PRODUCT_TYPES.SHIELD)],
        }),
      });

      expect(
        selectLastSubscriptionByProduct(
          state,
          PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        ),
      ).toBeUndefined();
    });
  });

  describe('selectLastSelectedPaymentMethodByProduct', () => {
    it('returns the cached payment method for the requested product', () => {
      const shieldPaymentMethod = {
        type: PAYMENT_TYPES.byCrypto,
        plan: RECURRING_INTERVALS.month,
        paymentTokenSymbol: 'USDC',
        cryptoAuthMethod: CRYPTO_AUTH_METHODS.ERC20_APPROVAL,
      };
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
        lastSelectedPaymentMethod: {
          [PRODUCT_TYPES.SHIELD]: shieldPaymentMethod,
        },
      });

      expect(
        selectLastSelectedPaymentMethodByProduct(state, PRODUCT_TYPES.SHIELD),
      ).toEqual(shieldPaymentMethod);
    });

    it('returns undefined when a per-product cached payment method is missing', () => {
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
        lastSelectedPaymentMethod: {
          [PRODUCT_TYPES.SHIELD]: {
            type: PAYMENT_TYPES.byCard,
            plan: RECURRING_INTERVALS.month,
          },
        },
      });

      expect(
        selectLastSelectedPaymentMethodByProduct(
          state,
          PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        ),
      ).toBeUndefined();
    });

    it('returns undefined when lastSelectedPaymentMethod is absent', () => {
      const state = createState({
        subscriptions: [],
        trialedProducts: [],
      });

      expect(
        selectLastSelectedPaymentMethodByProduct(state, PRODUCT_TYPES.SHIELD),
      ).toBeUndefined();
    });

    it('returns undefined when the controller is absent', () => {
      expect(
        selectLastSelectedPaymentMethodByProduct(
          createState(),
          PRODUCT_TYPES.SHIELD,
        ),
      ).toBeUndefined();
    });
  });

  describe('Money Account Plus entitlements', () => {
    const createPlusState = (entitlements: Partial<MoneyAccountEntitlements>) =>
      createState({
        subscriptions: [
          createSubscription({
            id: 'sub-plus',
            products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          }),
        ],
        trialedProducts: [],
        productEntitlements: {
          [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
            plan: 'premium',
            entitlements: {
              swapFeeWaiver: false,
              perpsFeeWaiver: false,
              predictFreeTx: false,
              premiumApy: false,
              ...entitlements,
            },
          },
        },
      });

    describe('selectSubscriptionBenefits', () => {
      const benefits = {
        billingPeriodId: 'bp_2026_08_15',
        swaps: {
          feeBips: '0',
          capMicroUsd: 500_000_000,
          consumedMicroUsd: 100_000_000,
          remainingMicroUsd: 400_000_000,
          exhausted: false,
        },
        perps: {
          builderFeeBips: '0',
          builderCode: 'code',
          capMicroUsd: 1_500_000_000,
          consumedMicroUsd: 500_000_000,
          remainingMicroUsd: 1_000_000_000,
          exhausted: false,
        },
        predict: {
          builderCode: 'code',
          capTxCount: 3,
          consumedTxCount: 1,
          remainingTxCount: 2,
          exhausted: false,
        },
      };

      it('returns persisted benefits from controller state', () => {
        const result = selectSubscriptionBenefits(
          createState({
            subscriptions: [],
            trialedProducts: [],
            benefits,
          }),
        );

        expect(result).toEqual(benefits);
      });

      it('returns undefined when benefits have not been fetched', () => {
        expect(
          selectSubscriptionBenefits(
            createState({
              subscriptions: [],
              trialedProducts: [],
            }),
          ),
        ).toBeUndefined();
      });

      it('returns undefined when the controller is absent', () => {
        expect(selectSubscriptionBenefits(createState())).toBeUndefined();
      });
    });

    describe('selectIsMoneyAccountPlusTrialing', () => {
      it('returns true when the Plus subscription status is trialing', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              status: SUBSCRIPTION_STATUSES.trialing,
            }),
          ],
          trialedProducts: [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS],
        });

        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(true);
      });

      it('returns true for a provisional Plus plan that still has trial days', () => {
        const subscription = createSubscription({
          id: 'sub-plus',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.provisional,
          trialPeriodDays: 14,
        });
        const state = createState({
          subscriptions: [subscription],
          trialedProducts: [],
        });

        expect(isMoneyAccountPlusFreeTrial(subscription)).toBe(true);
        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(true);
      });

      it('returns false for a provisional Plus plan with no trial days', () => {
        const subscription = createSubscription({
          id: 'sub-plus',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.provisional,
          trialPeriodDays: 0,
        });
        const state = createState({
          subscriptions: [subscription],
          trialedProducts: [],
        });

        expect(isMoneyAccountPlusFreeTrial(subscription)).toBe(false);
        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(false);
      });

      it('returns false when a paid Plus plan still carries trial days', () => {
        const subscription = createSubscription({
          id: 'sub-plus',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.active,
          trialPeriodDays: 14,
        });
        const state = createState({
          subscriptions: [subscription],
          trialedProducts: [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS],
        });

        expect(isMoneyAccountPlusFreeTrial(subscription)).toBe(false);
        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(false);
      });

      it('returns false when a paid Plus subscription remains in trialed products', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              status: SUBSCRIPTION_STATUSES.active,
            }),
          ],
          trialedProducts: [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS],
        });

        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(false);
      });

      it('returns false when only another product is trialing', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-shield',
              products: [createProduct(PRODUCT_TYPES.SHIELD)],
              status: SUBSCRIPTION_STATUSES.trialing,
            }),
          ],
          trialedProducts: [PRODUCT_TYPES.SHIELD],
        });

        expect(selectIsMoneyAccountPlusTrialing(state)).toBe(false);
      });

      it('returns false when the controller is absent', () => {
        expect(selectIsMoneyAccountPlusTrialing(createState())).toBe(false);
      });
    });

    describe('selectIsMoneyAccountPlusAnnual', () => {
      const createAnnualTestState = (interval: Subscription['interval']) =>
        createState({
          subscriptions: [
            createSubscription({
              id: 'sub-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              interval,
            }),
          ],
          trialedProducts: [],
        });

      it('returns true for an annual Plus subscription', () => {
        expect(
          selectIsMoneyAccountPlusAnnual(
            createAnnualTestState(RECURRING_INTERVALS.year),
          ),
        ).toBe(true);
      });

      it('returns false for a monthly Plus subscription', () => {
        expect(
          selectIsMoneyAccountPlusAnnual(
            createAnnualTestState(RECURRING_INTERVALS.month),
          ),
        ).toBe(false);
      });

      it('returns false when only another product is annual', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-shield',
              products: [createProduct(PRODUCT_TYPES.SHIELD)],
              interval: RECURRING_INTERVALS.year,
            }),
          ],
          trialedProducts: [],
        });

        expect(selectIsMoneyAccountPlusAnnual(state)).toBe(false);
      });

      it('returns false when the controller is absent', () => {
        expect(selectIsMoneyAccountPlusAnnual(createState())).toBe(false);
      });
    });

    describe('selectMoneyAccountPlusSubscription', () => {
      it('returns the Plus subscription when present', () => {
        const plusSubscription = createSubscription({
          id: 'sub-plus',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
        });

        expect(
          selectMoneyAccountPlusSubscription(
            createState({
              subscriptions: [plusSubscription],
              trialedProducts: [],
            }),
          ),
        ).toEqual(plusSubscription);
      });

      it('returns undefined when no Plus subscription exists', () => {
        expect(
          selectMoneyAccountPlusSubscription(
            createState({
              subscriptions: [
                createSubscription({
                  id: 'sub-shield',
                  products: [createProduct(PRODUCT_TYPES.SHIELD)],
                }),
              ],
              trialedProducts: [],
            }),
          ),
        ).toBeUndefined();
      });
    });

    describe('selectDisplayedMoneyAccountPlusSubscription', () => {
      it('prefers the current Plus subscription over the last one', () => {
        const current = createSubscription({
          id: 'sub-current',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.paused,
        });
        const last = createSubscription({
          id: 'sub-last',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.canceled,
        });

        expect(
          selectDisplayedMoneyAccountPlusSubscription(
            createState({
              subscriptions: [current],
              trialedProducts: [],
              lastSubscription: last,
            }),
          ),
        ).toEqual(current);
      });

      it('returns the last Plus subscription when the current list has none', () => {
        const last = createSubscription({
          id: 'sub-last',
          products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
          status: SUBSCRIPTION_STATUSES.canceled,
        });

        expect(
          selectDisplayedMoneyAccountPlusSubscription(
            createState({
              subscriptions: [],
              trialedProducts: [],
              lastSubscription: last,
            }),
          ),
        ).toEqual(last);
      });

      it('returns undefined when neither current nor last is Plus', () => {
        const last = createSubscription({
          id: 'sub-shield',
          products: [createProduct(PRODUCT_TYPES.SHIELD)],
          status: SUBSCRIPTION_STATUSES.canceled,
        });

        expect(
          selectDisplayedMoneyAccountPlusSubscription(
            createState({
              subscriptions: [],
              trialedProducts: [],
              lastSubscription: last,
            }),
          ),
        ).toBeUndefined();
      });
    });

    describe('selectHasAnyMoneyAccountPlusEntitlement', () => {
      it.each(Object.values(MoneyAccountFeature))(
        'returns true when only %s is granted',
        (feature) => {
          const state = createPlusState({ [feature]: true });

          expect(selectHasAnyMoneyAccountPlusEntitlement(state)).toBe(true);
        },
      );

      it('keeps entitlements for a past_due subscription the active-subscriber selector rejects', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              status: SUBSCRIPTION_STATUSES.pastDue,
            }),
          ],
          trialedProducts: [],
          productEntitlements: {
            [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
              plan: 'premium',
              entitlements: {
                swapFeeWaiver: true,
                perpsFeeWaiver: true,
                predictFreeTx: true,
                premiumApy: true,
              },
            },
          },
        });

        expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(false);
        expect(selectHasAnyMoneyAccountPlusEntitlement(state)).toBe(true);
      });

      it('returns false when every feature is revoked', () => {
        expect(
          selectHasAnyMoneyAccountPlusEntitlement(createPlusState({})),
        ).toBe(false);
      });

      it('ignores entitlements granted for another product', () => {
        const state = createState({
          subscriptions: [],
          trialedProducts: [],
          productEntitlements: {
            [PRODUCT_TYPES.SHIELD]: {
              entitlements: {
                shieldClaim: true,
                prioritySupport: true,
              },
            },
          },
        });

        expect(selectHasAnyMoneyAccountPlusEntitlement(state)).toBe(false);
      });

      it('fails closed when the controller is absent', () => {
        expect(selectHasAnyMoneyAccountPlusEntitlement(createState())).toBe(
          false,
        );
      });
    });

    describe('selectHasMoneyAccountPremiumApyEntitlement', () => {
      it('returns true when premiumApy is granted', () => {
        const state = createPlusState({ premiumApy: true });

        expect(selectHasMoneyAccountPremiumApyEntitlement(state)).toBe(true);
      });

      it('returns false when premiumApy is revoked', () => {
        expect(
          selectHasMoneyAccountPremiumApyEntitlement(createPlusState({})),
        ).toBe(false);
      });

      it('keeps premiumApy for a past_due subscription the active-subscriber selector rejects', () => {
        const state = createState({
          subscriptions: [
            createSubscription({
              id: 'sub-plus',
              products: [createProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS)],
              status: SUBSCRIPTION_STATUSES.pastDue,
            }),
          ],
          trialedProducts: [],
          productEntitlements: {
            [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
              plan: 'premium',
              entitlements: {
                swapFeeWaiver: false,
                perpsFeeWaiver: false,
                predictFreeTx: false,
                premiumApy: true,
              },
            },
          },
        });

        expect(selectIsMoneyAccountPlusSubscriber(state)).toBe(false);
        expect(selectHasMoneyAccountPremiumApyEntitlement(state)).toBe(true);
      });

      it('fails closed when the controller is absent', () => {
        expect(selectHasMoneyAccountPremiumApyEntitlement(createState())).toBe(
          false,
        );
      });
    });
  });
  describe('selectMoneyAccountPlusRefund', () => {
    const refund = {
      id: 'sub-refund',
      status: 'pending' as const,
      unitAmount: 4999,
      unitDecimals: 2,
      currency: 'usd',
      requestedAt: '2027-11-18T10:00:00.000Z',
      deadline: '2027-12-02T10:00:00.000Z',
    };
    const plusProduct = {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 4999,
      unitDecimals: 2,
    };

    it('returns the refund of a current subscription', () => {
      const state = createState({
        subscriptions: [
          createSubscription({ id: 'sub-1', products: [plusProduct], refund }),
        ],
        trialedProducts: [],
      });

      expect(selectMoneyAccountPlusRefund(state)).toEqual(refund);
    });

    it('returns the refund of the last subscription when the list is empty', () => {
      const state = createState({
        subscriptions: [],
        lastSubscription: createSubscription({
          id: 'sub-1',
          products: [plusProduct],
          status: SUBSCRIPTION_STATUSES.canceled,
          refund,
        }),
        trialedProducts: [],
      });

      expect(selectMoneyAccountPlusRefund(state)).toEqual(refund);
    });

    it('returns undefined when the refund is null', () => {
      const state = createState({
        subscriptions: [
          createSubscription({
            id: 'sub-1',
            products: [plusProduct],
            refund: null,
          }),
        ],
        trialedProducts: [],
      });

      expect(selectMoneyAccountPlusRefund(state)).toBeUndefined();
    });

    it('returns undefined without a subscription', () => {
      expect(selectMoneyAccountPlusRefund(createState())).toBeUndefined();
    });
  });
});
