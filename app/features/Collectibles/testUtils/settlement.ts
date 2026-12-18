import { SolScope } from '@metamask/keyring-api';

export const MAINNET_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const MAINNET_ASSET =
  `${SolScope.Mainnet}/token:${MAINNET_MINT}` as const;
export const DEVNET_MINT = 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';
export const DEVNET_ASSET = `${SolScope.Devnet}/token:${DEVNET_MINT}` as const;
