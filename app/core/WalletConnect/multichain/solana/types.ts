import type { CaipChainId } from '@metamask/utils';

export type SolanaCommitment = 'processed' | 'confirmed' | 'finalized';

export interface SolanaSignTransactionOptions {
  preflightCommitment?: SolanaCommitment;
  minContextSlot?: number;
}

export interface SolanaSignAndSendTransactionOptions
  extends SolanaSignTransactionOptions {
  commitment?: SolanaCommitment;
  skipPreflight?: boolean;
  maxRetries?: number;
}

/**
 * WalletConnect Solana RPC contract supported by the mobile bridge.
 *
 * Supports only `solana_signTransaction`, `solana_signAndSendTransaction`, and
 * `solana_signMessage`. (`solana_signAllTransactions`,
 * `solana_signAndSendAllTransactions`, and `solana_signIn` are intentionally
 * omitted.)
 *
 * @see https://docs.reown.com/advanced/multichain/rpc-reference/solana-rpc
 */
export interface SolanaWalletConnectSpec {
  solana_signMessage: {
    params: {
      pubkey: string;
      message: string;
    };
    response: {
      signature: string;
    };
  };
  solana_signTransaction: {
    params: {
      transaction: string;
      pubkey?: string;
      options?: SolanaSignTransactionOptions;
      [key: string]: unknown;
    };
    response: {
      signature: string;
      transaction?: string;
    };
  };
  solana_signAndSendTransaction: {
    params: {
      transaction: string;
      pubkey?: string;
      options?: SolanaSignAndSendTransactionOptions;
      sendOptions?: SolanaSignAndSendTransactionOptions;
    };
    response: {
      signature: string;
    };
  };
}

/**
 * Solana Snap RPC contract (`@metamask/solana-wallet-snap`) used via
 * `MultichainRoutingService`.
 */
export interface SolanaSnapSpec {
  signMessage: {
    params: {
      account: { address: string };
      message: string;
    };
    response: {
      signature: string;
      signedMessage: string;
      signatureType: 'ed25519';
    };
  };
  signTransaction: {
    params: {
      account: { address: string };
      transaction: string;
      scope: CaipChainId;
      options?: SolanaSignTransactionOptions;
    };
    response: {
      signedTransaction: string;
    };
  };
  signAndSendTransaction: {
    params: {
      account: { address: string };
      transaction: string;
      scope: CaipChainId;
      options?: SolanaSignAndSendTransactionOptions;
    };
    response: {
      signature: string;
    };
  };
}
