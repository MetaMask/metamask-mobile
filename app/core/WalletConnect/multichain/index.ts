/**
 * Public barrel for the WalletConnect multichain adapter layer. The WC2
 * classes only depend on this entry point and never import a specific
 * chain directly.
 */
export {
  buildSessionPropertiesByAdapters,
  enrichCaveatValueByAdapters,
  getScopedPermissionsByAdapters,
  normalizeCaipChainIdInboundByAdapter,
  handleRequestByAdapter,
  isRedirectMethodByAdapterChain,
} from './helpers';
export {
  doesProposalOrSessionIncludeNamespace,
  filterNamespaces,
} from './utils';
export type {
  AdapterHandleRequestArgs,
  ChainAdapter,
  MultichainEngineCaller,
  NamespaceConfig,
  ProposalParamsLight,
} from './types';
