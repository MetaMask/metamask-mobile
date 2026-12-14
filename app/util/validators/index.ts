import { ethers } from 'ethers';
import { Encryptor, LEGACY_DERIVATION_OPTIONS } from '../../core/Encryptor';
import { regex } from '../regex';

export const failedSeedPhraseRequirements = (seed: string): boolean => {
  const wordCount = seed.split(/\s/u).length;
  return wordCount % 3 !== 0 || wordCount > 24 || wordCount < 12;
};

/**
 * This method validates and decrypts a raw vault. Only works with iOS/Android vaults!
 * The extension uses different cryptography for the vault.
 * @param {string} password - users password related to vault
 * @param {string} vault - exported from ios/android filesystem
 * @returns seed phrase from vault
 */
export const parseVaultValue = async (
  password: string,
  vault: string,
): Promise<string | undefined> => {
  let vaultSeed: string | undefined;

  if (vault[0] === '{' && vault[vault.length - 1] === '}')
    try {
      const seedObject = JSON.parse(vault);
      if (
        seedObject?.cipher &&
        seedObject?.salt &&
        seedObject?.iv &&
        seedObject?.lib
      ) {
        const encryptor = new Encryptor({
          keyDerivationOptions: LEGACY_DERIVATION_OPTIONS,
        });
        const result = (await encryptor.decrypt(password, vault)) as {
          data?: { mnemonic?: string };
        }[];
        vaultSeed = result[0]?.data?.mnemonic;
      }
    } catch (error) {
      //No-op
    }
  return vaultSeed;
};

export const parseSeedPhrase = (seedPhrase: string): string =>
  (seedPhrase || '').trim().toLowerCase().match(regex.seedPhrase)?.join(' ') ||
  '';

export const { isValidMnemonic } = ethers.utils;

const PRIVATE_KEY_REGEX = /^(0x)?[0-9a-f]{64}$/iu;

/**
 * Whether the content looks like a Secret Recovery Phrase or a raw private key.
 * Such content must never be shared with a dapp.
 *
 * @param content - Raw content, e.g. a scanned QR code payload.
 * @returns True if the content is a valid mnemonic or a 64-character hex string.
 */
export const isSecretRecoveryPhraseOrPrivateKey = (
  content: string,
): boolean => {
  if (PRIVATE_KEY_REGEX.test(content.trim())) {
    return true;
  }
  const seedPhrase = parseSeedPhrase(content);
  return (
    !failedSeedPhraseRequirements(seedPhrase) && isValidMnemonic(seedPhrase)
  );
};
