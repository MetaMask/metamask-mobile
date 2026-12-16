/**
 * Public barrel for the WalletConnect multichain adapter layer. The WC2
 * classes only depend on this entry point and never import a specific
 * chain directly.
 */
export {
  buildSessionPropertiesByAdapters,
  enrichCaveatValueByAdapters,
  getDisabledAdapterSessionNamespaces,
  getScopedPermissionsByAdapters,
  getUnapprovableProposalError,
  getUnsupportedProposalError,
  normalizeCaipChainIdInboundByAdapter,
  handleRequestByAdapter,
  isRedirectMethodByAdapterChain,
} from './helpers';
export {
  doesProposalOrSessionIncludeNamespace,
  filterNamespaces,
  getPermittedCaipAccountIds,
  toWalletConnectErrorResponse,
} from './utils';
export type {
  AdapterHandleRequestArgs,
  ChainAdapter,
  NamespaceConfig,
  ProposalParamsLight,
  WalletConnectErrorResponse,
} from './types';
