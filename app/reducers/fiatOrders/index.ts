import { Order } from '@metamask/money-mvmt-sdk';
import { createSelector } from 'reselect';
import { Region } from '../../components/UI/Ramp/Aggregator/types';
import type {
  DepositRegion,
  DepositCryptoCurrency,
  DepositPaymentMethod,
} from '../../components/UI/Ramp/types/legacyDeposit';
import type { RampsOrder } from '@metamask/ramps-controller';
import { selectSelectedAccountGroupWithInternalAccountsAddresses } from '../../selectors/multichainAccounts/accountTreeController';
import { selectChainId } from '../../selectors/networkController';
import { selectSelectedInternalAccountFormattedAddress } from '../../selectors/accountsController';
import {
  FIAT_ORDER_PROVIDERS,
  FIAT_ORDER_STATES,
} from '../../constants/on-ramp';
import {
  Action,
  ACTIONS,
  CustomIdData,
  FiatOrder,
  FiatOrdersState,
} from './types';
import type { RootState } from '../';
import { getDecimalChainId } from '../../util/networks';

export type { FiatOrder } from './types';

/** Action Creators */

export const resetFiatOrders = () => ({
  type: ACTIONS.FIAT_RESET,
});
export const addFiatOrder = (order: FiatOrder) => ({
  type: ACTIONS.FIAT_ADD_ORDER,
  payload: order,
});
export const removeFiatOrder = (order: FiatOrder) => ({
  type: ACTIONS.FIAT_REMOVE_ORDER,
  payload: order,
});
export const updateFiatOrder = (order: FiatOrder) => ({
  type: ACTIONS.FIAT_UPDATE_ORDER,
  payload: order,
});
export const setFiatOrdersRegionAGG = (region: Region | null) => ({
  type: ACTIONS.FIAT_SET_REGION_AGG,
  payload: region,
});
export const setFiatOrdersRegionDeposit = (region: DepositRegion | null) => ({
  type: ACTIONS.FIAT_SET_REGION_DEPOSIT,
  payload: region,
});
export const setFiatOrdersCryptoCurrencyDeposit = (
  cryptoCurrency: DepositCryptoCurrency | null,
) => ({
  type: ACTIONS.FIAT_SET_CRYPTO_CURRENCY_DEPOSIT,
  payload: cryptoCurrency,
});
export const setFiatOrdersPaymentMethodDeposit = (
  paymentMethod: DepositPaymentMethod | null,
) => ({
  type: ACTIONS.FIAT_SET_PAYMENT_METHOD_DEPOSIT,
  payload: paymentMethod,
});
export const setFiatOrdersPaymentMethodAGG = (
  paymentMethodId: string | null,
) => ({
  type: ACTIONS.FIAT_SET_PAYMENT_METHOD_AGG,
  payload: paymentMethodId,
});
export const setFiatOrdersGetStartedAGG = (getStartedFlag: boolean) => ({
  type: ACTIONS.FIAT_SET_GETSTARTED_AGG,
  payload: getStartedFlag,
});
export const setFiatOrdersGetStartedSell = (getStartedFlag: boolean) => ({
  type: ACTIONS.FIAT_SET_GETSTARTED_SELL,
  payload: getStartedFlag,
});
export const setFiatOrdersGetStartedDeposit = (getStartedFlag: boolean) => ({
  type: ACTIONS.FIAT_SET_GETSTARTED_DEPOSIT,
  payload: getStartedFlag,
});
export const addFiatCustomIdData = (customIdData: CustomIdData) => ({
  type: ACTIONS.FIAT_ADD_CUSTOM_ID_DATA,
  payload: customIdData,
});
export const updateFiatCustomIdData = (customIdData: CustomIdData) => ({
  type: ACTIONS.FIAT_UPDATE_CUSTOM_ID_DATA,
  payload: customIdData,
});
export const removeFiatCustomIdData = (customIdData: CustomIdData) => ({
  type: ACTIONS.FIAT_REMOVE_CUSTOM_ID_DATA,
  payload: customIdData,
});
export const addAuthenticationUrl = (authenticationUrl: string) => ({
  type: ACTIONS.FIAT_ADD_AUTHENTICATION_URL,
  payload: authenticationUrl,
});
export const removeAuthenticationUrl = (authenticationUrl: string) => ({
  type: ACTIONS.FIAT_REMOVE_AUTHENTICATION_URL,
  payload: authenticationUrl,
});
export const addActivationKey = (activationKey: string, label?: string) => ({
  type: ACTIONS.FIAT_ADD_ACTIVATION_KEY,
  payload: { key: activationKey, label },
});
export const removeActivationKey = (activationKey: string) => ({
  type: ACTIONS.FIAT_REMOVE_ACTIVATION_KEY,
  payload: activationKey,
});
export const updateActivationKey = (
  activationKey: string,
  label: string,
  active: boolean,
) => ({
  type: ACTIONS.FIAT_UPDATE_ACTIVATION_KEY,
  payload: { key: activationKey, active, label },
});

export const updateOnRampNetworks = (
  networks: FiatOrdersState['networks'],
) => ({
  type: ACTIONS.FIAT_UPDATE_NETWORKS,
  payload: networks,
});

export const setFiatSellTxHash = (orderId: string, txHash: string) => ({
  type: ACTIONS.FIAT_SET_SELL_TX_HASH,
  payload: { orderId, txHash },
});

export const removeFiatSellTxHash = (orderId: string) => ({
  type: ACTIONS.FIAT_REMOVE_SELL_TX_HASH,
  payload: orderId,
});

export const setHasAgreedTransakNativePolicy = (hasAgreed: boolean) => ({
  type: ACTIONS.FIAT_SET_HAS_AGREED_TRANSAK_NATIVE_POLICY,
  payload: hasAgreed,
});

/**
 * Selectors
 */

/**
 * Get the provider display name
 * @param {FIAT_ORDER_PROVIDERS} provider
 */
export const getProviderName = (
  provider: FIAT_ORDER_PROVIDERS,
  data: FiatOrder['data'],
) => {
  switch (provider) {
    case FIAT_ORDER_PROVIDERS.WYRE:
    case FIAT_ORDER_PROVIDERS.WYRE_APPLE_PAY: {
      return 'Wyre';
    }
    case FIAT_ORDER_PROVIDERS.TRANSAK:
    case FIAT_ORDER_PROVIDERS.DEPOSIT: {
      return 'Transak';
    }
    case FIAT_ORDER_PROVIDERS.MOONPAY: {
      return 'MoonPay';
    }
    case FIAT_ORDER_PROVIDERS.RAMPS_V2: {
      const providerName = (data as RampsOrder).provider?.name;
      return providerName ? `${providerName}` : '...';
    }
    case FIAT_ORDER_PROVIDERS.AGGREGATOR: {
      const providerName = (data as Order).provider?.name;
      return providerName ? `${providerName}` : '...';
    }
    default: {
      return provider;
    }
  }
};

const ordersSelector = (state: RootState) =>
  (state.fiatOrders.orders as FiatOrdersState['orders']) || [];
export const chainIdSelector: (state: RootState) => string = (
  state: RootState,
) => getDecimalChainId(selectChainId(state));
export const selectedAddressSelector: (
  state: RootState,
) => string | undefined = (state: RootState) =>
  selectSelectedInternalAccountFormattedAddress(state);
export const fiatOrdersRegionSelectorAgg: (
  state: RootState,
) => FiatOrdersState['selectedRegionAgg'] = (state: RootState) =>
  state.fiatOrders.selectedRegionAgg;
export const fiatOrdersRegionSelectorDeposit: (
  state: RootState,
) => FiatOrdersState['selectedRegionDeposit'] = (state: RootState) =>
  state.fiatOrders.selectedRegionDeposit;
export const fiatOrdersCryptoCurrencySelectorDeposit: (
  state: RootState,
) => FiatOrdersState['selectedCryptoCurrencyDeposit'] = (state: RootState) =>
  state.fiatOrders.selectedCryptoCurrencyDeposit;
export const fiatOrdersPaymentMethodSelectorDeposit: (
  state: RootState,
) => FiatOrdersState['selectedPaymentMethodDeposit'] = (state: RootState) =>
  state.fiatOrders.selectedPaymentMethodDeposit;
export const fiatOrdersPaymentMethodSelectorAgg: (
  state: RootState,
) => FiatOrdersState['selectedPaymentMethodAgg'] = (state: RootState) =>
  state.fiatOrders.selectedPaymentMethodAgg;
export const fiatOrdersGetStartedAgg: (
  state: RootState,
) => FiatOrdersState['getStartedAgg'] = (state: RootState) =>
  state.fiatOrders.getStartedAgg;
export const fiatOrdersGetStartedSell: (
  state: RootState,
) => FiatOrdersState['getStartedSell'] = (state: RootState) =>
  state.fiatOrders.getStartedSell;
export const fiatOrdersGetStartedDeposit: (
  state: RootState,
) => FiatOrdersState['getStartedDeposit'] = (state: RootState) =>
  state.fiatOrders.getStartedDeposit;

export const selectHasAgreedTransakNativePolicy = (state: RootState): boolean =>
  state.fiatOrders.hasAgreedTransakNativePolicy === true;

export const getOrdersProviders = createSelector(ordersSelector, (orders) => {
  const providers = orders
    .filter(
      (order) =>
        (order.provider === FIAT_ORDER_PROVIDERS.AGGREGATOR ||
          order.provider === FIAT_ORDER_PROVIDERS.RAMPS_V2) &&
        order.state === FIAT_ORDER_STATES.COMPLETED &&
        ((order.data as Order)?.provider?.id ||
          (order.data as RampsOrder)?.provider?.id),
    )
    .map((order) =>
      order.provider === FIAT_ORDER_PROVIDERS.RAMPS_V2
        ? (order.data as RampsOrder).provider?.id
        : (order.data as Order).provider?.id,
    );
  return Array.from(new Set(providers));
});

export const getOrders = createSelector(
  ordersSelector,
  selectSelectedAccountGroupWithInternalAccountsAddresses,
  (orders, selectedAccountGroupWithInternalAccountsAddresses) =>
    orders.filter((order) =>
      selectedAccountGroupWithInternalAccountsAddresses.includes(order.account),
    ),
);

/**
 * Marks a native Deposit or direct Transak order in legacy history. The native provider's id
 * differs per environment, so callers resolve it against the provider list.
 */
export const LEGACY_NATIVE_DEPOSIT_PROVIDER_ID = 'native-deposit';

/**
 * Completed legacy buy orders from every account, as provider history entries
 * (`providerId`, `completedAt`). Sell orders are left out.
 */
export const getCompletedLegacyBuyHistory = createSelector(
  ordersSelector,
  (orders) =>
    orders.reduce<{ providerId: string; completedAt: number }[]>(
      (history, order) => {
        if (
          order.state !== FIAT_ORDER_STATES.COMPLETED ||
          String(order.orderType).toUpperCase() === 'SELL'
        ) {
          return history;
        }
        let providerId: string | undefined;
        if (
          order.provider === FIAT_ORDER_PROVIDERS.AGGREGATOR ||
          order.provider === FIAT_ORDER_PROVIDERS.RAMPS_V2
        ) {
          providerId = (order.data as Order | RampsOrder | undefined)?.provider
            ?.id;
        } else if (
          order.provider === FIAT_ORDER_PROVIDERS.DEPOSIT ||
          order.provider === FIAT_ORDER_PROVIDERS.TRANSAK
        ) {
          providerId = LEGACY_NATIVE_DEPOSIT_PROVIDER_ID;
        } else {
          providerId = order.provider;
        }
        if (providerId) {
          history.push({ providerId, completedAt: order.createdAt });
        }
        return history;
      },
      [],
    ),
);

export const getAllDepositOrders = createSelector(ordersSelector, (orders) =>
  orders.filter((order) => order.provider === FIAT_ORDER_PROVIDERS.DEPOSIT),
);

export const getPendingOrders = createSelector(getOrders, (orders) =>
  orders.filter((order) => order.state === FIAT_ORDER_STATES.PENDING),
);

export const getForceUpdateOrders = createSelector(ordersSelector, (orders) =>
  orders.filter((order) => order.forceUpdate),
);

const customOrdersSelector: (
  state: RootState,
) => FiatOrdersState['customOrderIds'] = (state: RootState) =>
  state.fiatOrders.customOrderIds || [];

export const getCustomOrderIds = createSelector(
  customOrdersSelector,
  selectSelectedAccountGroupWithInternalAccountsAddresses,
  (customOrderIds, selectedAccountGroupWithInternalAccountsAddresses) =>
    customOrderIds.filter((customOrderId) =>
      selectedAccountGroupWithInternalAccountsAddresses.includes(
        customOrderId.account,
      ),
    ),
);

export const getOrderById: (
  state: RootState,
  orderId?: FiatOrder['id'],
) => FiatOrder | undefined = createSelector(
  [ordersSelector, (_state: RootState, orderId?: FiatOrder['id']) => orderId],
  (orders, orderId) => orders.find((order) => order.id === orderId),
);

export const getAuthenticationUrls: (
  state: RootState,
) => FiatOrdersState['authenticationUrls'] = (state: RootState) =>
  state.fiatOrders.authenticationUrls || [];

export const getActivationKeys: (
  state: RootState,
) => FiatOrdersState['activationKeys'] = (state: RootState) =>
  state.fiatOrders.activationKeys || [];

export const getHasOrders = createSelector(
  getOrders,
  (orders) => orders.length > 0,
);

export const getRampNetworks: (
  state: RootState,
) => FiatOrdersState['networks'] = (state: RootState) =>
  state.fiatOrders.networks || [];

export const networkShortNameSelector = createSelector(
  chainIdSelector,
  getRampNetworks,
  (chainId, networks) => {
    const network = networks.find(
      (aggregatorNetwork) => aggregatorNetwork.chainId === chainId,
    );

    return network?.shortName;
  },
);

export const getDetectedGeolocation: (
  state: RootState,
) => string | undefined = (state: RootState) => {
  const location =
    state.engine?.backgroundState?.GeolocationController?.location;
  return location === 'UNKNOWN' || !location ? undefined : location;
};

export const initialState: FiatOrdersState = {
  orders: [],
  customOrderIds: [],
  networks: [],
  selectedRegionAgg: null,
  selectedRegionDeposit: null,
  selectedCryptoCurrencyDeposit: null,
  selectedPaymentMethodDeposit: null,
  selectedPaymentMethodAgg: null,
  getStartedAgg: false,
  getStartedSell: false,
  getStartedDeposit: false,
  hasAgreedTransakNativePolicy: false,
  authenticationUrls: [],
  activationKeys: [],
};

const findOrderIndex = (
  provider: FiatOrder['provider'],
  id: FiatOrder['id'],
  orders: FiatOrder[],
) =>
  orders.findIndex((order) => order.id === id && order.provider === provider);

const findCustomIdIndex = (
  id: FiatOrder['id'],
  customOrderIds: CustomIdData[],
) => customOrderIds.findIndex((customOrderId) => customOrderId.id === id);

const fiatOrderReducer: (
  state: FiatOrdersState | undefined,
  action: Action | Record<'type', null>,
) => FiatOrdersState = (state = initialState, action = { type: null }) => {
  switch (action.type) {
    case ACTIONS.FIAT_ADD_ORDER: {
      const orders = state.orders;
      const order = action.payload;
      const index = findOrderIndex(order.provider, order.id, orders);
      if (index !== -1) {
        return state;
      }
      return {
        ...state,
        orders: [action.payload, ...state.orders],
      };
    }
    case ACTIONS.FIAT_UPDATE_ORDER: {
      const orders = state.orders;
      const order = action.payload;
      const index = findOrderIndex(order.provider, order.id, orders);
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        orders: [
          ...orders.slice(0, index),
          {
            ...orders[index],
            ...order,
          },
          ...orders.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_REMOVE_ORDER: {
      const orders = state.orders;
      const order = action.payload;
      const index = findOrderIndex(order.provider, order.id, state.orders);
      if (index === -1) {
        return state;
      }

      return {
        ...state,
        orders: [...orders.slice(0, index), ...orders.slice(index + 1)],
      };
    }
    case ACTIONS.FIAT_RESET: {
      return initialState;
    }
    case ACTIONS.FIAT_SET_GETSTARTED_AGG: {
      return {
        ...state,
        getStartedAgg: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_GETSTARTED_SELL: {
      return {
        ...state,
        getStartedSell: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_GETSTARTED_DEPOSIT: {
      return {
        ...state,
        getStartedDeposit: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_REGION_AGG: {
      return {
        ...state,
        selectedRegionAgg: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_REGION_DEPOSIT: {
      return {
        ...state,
        selectedRegionDeposit: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_CRYPTO_CURRENCY_DEPOSIT: {
      return {
        ...state,
        selectedCryptoCurrencyDeposit: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_PAYMENT_METHOD_DEPOSIT: {
      return {
        ...state,
        selectedPaymentMethodDeposit: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_PAYMENT_METHOD_AGG: {
      return {
        ...state,
        selectedPaymentMethodAgg: action.payload,
      };
    }
    case ACTIONS.FIAT_ADD_CUSTOM_ID_DATA: {
      const customOrderIds = state.customOrderIds;
      const customIdData = action.payload;
      const index = findCustomIdIndex(customIdData.id, customOrderIds);
      if (index !== -1) {
        return state;
      }
      return {
        ...state,
        customOrderIds: [...state.customOrderIds, action.payload],
      };
    }
    case ACTIONS.FIAT_UPDATE_CUSTOM_ID_DATA: {
      const customOrderIds = state.customOrderIds;
      const customIdData = action.payload;
      const index = findCustomIdIndex(customIdData.id, customOrderIds);
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        customOrderIds: [
          ...customOrderIds.slice(0, index),
          {
            ...customOrderIds[index],
            ...customIdData,
          },
          ...customOrderIds.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_REMOVE_CUSTOM_ID_DATA: {
      const customOrderIds = state.customOrderIds;
      const customIdData = action.payload;
      const index = findCustomIdIndex(customIdData.id, customOrderIds);
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        customOrderIds: [
          ...customOrderIds.slice(0, index),
          ...customOrderIds.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_ADD_AUTHENTICATION_URL: {
      const authenticationUrls = state.authenticationUrls;
      const authenticationUrl = action.payload;
      const index = authenticationUrls.findIndex(
        (url) => url === authenticationUrl,
      );
      if (index !== -1) {
        return state;
      }
      return {
        ...state,
        authenticationUrls: [...state.authenticationUrls, authenticationUrl],
      };
    }
    case ACTIONS.FIAT_REMOVE_AUTHENTICATION_URL: {
      const authenticationUrls = state.authenticationUrls;
      const authenticationUrl = action.payload;
      const index = authenticationUrls.findIndex(
        (url) => url === authenticationUrl,
      );
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        authenticationUrls: [
          ...authenticationUrls.slice(0, index),
          ...authenticationUrls.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_ADD_ACTIVATION_KEY: {
      const activationKeys = state.activationKeys;
      const { key, label } = action.payload;
      const index = activationKeys.findIndex(
        (activationKey) => activationKey.key === key,
      );
      if (index !== -1) {
        return state;
      }
      return {
        ...state,
        activationKeys: [...state.activationKeys, { key, label, active: true }],
      };
    }
    case ACTIONS.FIAT_REMOVE_ACTIVATION_KEY: {
      const activationKeys = state.activationKeys;
      const key = action.payload;
      const index = activationKeys.findIndex(
        (activationKey) => activationKey.key === key,
      );
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        activationKeys: [
          ...activationKeys.slice(0, index),
          ...activationKeys.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_UPDATE_ACTIVATION_KEY: {
      const activationKeys = state.activationKeys;
      const { key, active, label } = action.payload;
      const index = activationKeys.findIndex(
        (activationKey) => activationKey.key === key,
      );
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        activationKeys: [
          ...activationKeys.slice(0, index),
          {
            ...activationKeys[index],
            label: label ?? activationKeys[index].label,
            active,
          },
          ...activationKeys.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_UPDATE_NETWORKS: {
      return {
        ...state,
        networks: action.payload,
      };
    }
    case ACTIONS.FIAT_SET_SELL_TX_HASH: {
      const { orderId, txHash } = action.payload;
      const orders = state.orders;
      const index = orders.findIndex((order) => order.id === orderId);
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        orders: [
          ...orders.slice(0, index),
          {
            ...orders[index],
            sellTxHash: txHash,
          },
          ...orders.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_REMOVE_SELL_TX_HASH: {
      const orderId = action.payload;
      const orders = state.orders;
      const index = orders.findIndex((order) => order.id === orderId);
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        orders: [
          ...orders.slice(0, index),
          {
            ...orders[index],
            sellTxHash: undefined,
          },
          ...orders.slice(index + 1),
        ],
      };
    }
    case ACTIONS.FIAT_SET_HAS_AGREED_TRANSAK_NATIVE_POLICY: {
      return {
        ...state,
        hasAgreedTransakNativePolicy: action.payload,
      };
    }

    default: {
      return state;
    }
  }
};

export default fiatOrderReducer;
