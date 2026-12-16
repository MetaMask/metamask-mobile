import { v5 as uuidv5 } from 'uuid';

/**
 * Fixed namespace used to derive WalletConnect `remote_session_id` values.
 * Must never change: it is what makes the derivation stable across app
 * launches and across app versions.
 */
export const WC_SESSION_ID_NAMESPACE = '2e7bd3d3-2b90-40a0-9e86-bbbab5a1ddc5';

// Why the session id is derived rather than randomly generated:
//
// - The value must be identical in the connection-lifecycle events (emitted by
//   WalletConnectV2 while handling the session proposal) and on later
//   transaction and signature events. Signatures go through the session
//   BackgroundBridge. eth_sendTransaction does not: handleSendTransaction
//   writes the confirmation metric itself and must use this same derivation.
//   Deriving from the pairing topic means both sides arrive at the same id
//   without sharing state or persisting anything, and it survives app
//   restarts and session restoration.
// - It keeps remote_session_id a UUID, matching the shape MetaMask Connect
//   (MWP) and SDK v1 already emit, so warehouse joins on that column work
//   uniformly across transports.
// - Hashing avoids putting the raw WalletConnect pairing topic — a protocol
//   identifier for the pairing — into analytics.
//
// NOTE ON JOIN SEMANTICS: for MetaMask Connect, remote_session_id equals the
// dapp-side anon_id, so the join is dapp -> wallet. WalletConnect has no
// first-party dapp-side telemetry, so this id is wallet-generated and the join
// is wallet-internal: WC connection events <-> WC transaction/signature events.
// That is enough for connection success rate and conversion-to-transaction,
// which is what the WC vs MetaMask Connect comparison needs.
/**
 * Derive the analytics `remote_session_id` for a WalletConnect connection from
 * its pairing topic (which is what we use as the `channelId` everywhere in the
 * WC code).
 */
export function getWalletConnectSessionId(pairingTopic: string): string {
  return uuidv5(pairingTopic, WC_SESSION_ID_NAMESPACE);
}

/**
 * Normalize a WalletConnect session's self-reported dapp URL into the origin
 * recorded on `Dapp Transaction Failed`.
 *
 * Only `scheme://host[:port]` is kept: the URL is dapp self-reported, so its
 * path, query, and fragment never reach analytics. A missing, unparsable, or
 * non-http(s) value falls back to the session's hashed `remote_session_id`
 * (`getWalletConnectSessionId`), the same non-identifying stand-in every
 * other WalletConnect analytics event uses, so the raw pairing topic / channel
 * id never enters analytics.
 *
 * @param selfReportedOrigin - The dapp URL self-reported in the session's peer
 * metadata, if any.
 * @param origin - The unspoofable channel id the session requests with.
 * @returns The URL origin, or the session's hashed id.
 */
export function resolveSessionMetricsOrigin(
  selfReportedOrigin: string,
  origin: string,
): string {
  try {
    if (selfReportedOrigin) {
      const url = new URL(selfReportedOrigin);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    }
  } catch {
    // Unparsable URL: fall back to the hashed session id below.
  }
  return getWalletConnectSessionId(origin);
}
