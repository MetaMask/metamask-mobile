# Kalshi device key

After SRP login, mobile holds a P-256 device key and a 16-byte salt. The A2T `nonce` is `base64url(SHA-256(public key || salt))`. `a2tSession.ensureA2T` posts that public key and salt once to MetaMask Auth with the MetaMask JWT in the `Authorization` header. Auth returns `access_token`, `expires_in`, and `token_type`. The session caches `access_token` until shortly before it expires.

`auth/p256DeviceKey.ts` implements the allowlisted `device-p256-salt-v1` key strategy. It does not choose Kalshi behavior itself. The Engine-owned `PredictDeviceAuthService` binds it once to the bundled authentication profile, which supplies the stable key slot. The implementation fixes the uncompressed public key, the raw `r || s` signature, the 16-byte salt, and the SHA-256 commitment. It derives keychain storage from the slot so profiles cannot supply raw keychain IDs. The service applies the Predict and Kalshi feature gates and owns the in-memory A2T session.

The authentication profile ID and device-key slot are separate. An A2T protocol revision can select a new profile while keeping `kalshi-v1`. Changing the key slot is the explicit key-rotation boundary. Remote configuration may select a bundled profile ID, never supply or override cryptographic instructions.

Locking the wallet or disabling Kalshi drops the plaintext key and A2T. Leaving the Predict stack does not discard the Engine session. The encrypted copy stays until wallet reset calls `PredictDeviceAuthService:reset`.

Lock, wallet reset, and replacement of the Predict User or authentication profile synchronously revoke in-flight signing work. Each operation and server-proposed read captures a session generation and the active identity, profile, and public key. The service rechecks them after preparation, after an approval claim, immediately before key use, and after cryptography settles. A lock followed by an unlock cannot revive an older operation. Cryptography already running may finish, and its revoked envelope is never returned.

Reset clears the active session and plaintext key before its first await, queues deletion behind outstanding key storage work, and refuses new key preparation until deletion settles. An older key load cannot repopulate memory or return public material after reset. Other lifecycle clears keep the encrypted device key and never silently rotate its slot.

Approval claims and clears are serialized, including the initial pin and later signature-count writes. A clear revokes a pending claim immediately, and the old write settles before the queued clear and any new-generation claim. The ledger is a soft approval-use policy, not a cryptographic replay boundary. The server's idempotency key is the order replay boundary. Only an actual user confirmation can authorize a new pin; renewal and recovery never grant confirmation.

The private key never leaves the module. Callers receive the 65-byte uncompressed public point (`0x04 || X || Y`), the 16-byte salt, and the unpadded base64url forms of both. The profile-bound implementation returns a 64-byte `r || s` signature over SHA-256, which Kalshi verifies.

## Current software key build

The key is a software key from `@noble/curves` (`p256`, secp256r1 / prime256v1). `SecureKeychain.setSecureItem` encrypts the private key and salt together under the slot-derived keychain service (`com.metamask.predict.device-key.kalshi-v1`) with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, matching other app secrets such as Card and Ramp tokens. The stored record is `{ v: 2, keySlot, secretKey, salt }`. An older version, a different key slot, or a corrupt payload is discarded and replaced. An integer version newer than 2 stays in the keychain, and the read returns no key. The public key is derived on load so it cannot drift from the private key.

`SecureKeychain` encrypts with the app fox code before the value reaches the OS keychain. Reading it back does not require the wallet password. The module still refuses to load the plaintext until `KeyringController` is unlocked, and it zeros that plaintext on lock. Wallet reset calls the profile-bound delete operation, which removes the keychain item as well.

An app kill keeps the encrypted key. The next unlock loads the same key and salt so the A2T nonce stays stable. Once loaded, the software key is an exportable key in the JS heap, so a debugger or memory dump can read it while the wallet is unlocked.

Do not copy the private key into AsyncStorage, MMKV, Redux, logs, or the KeyringController vault.

## Venue signing profiles

[ADR-0007](./adr/0007-release-pinned-signing-profiles.md) defines how the phone checks Predict API bytes against the release's LaunchDarkly hash and built-in signing limits. The service rechecks authorization before key use and before returning an envelope. `PredictDeviceAuthService` never exposes generic arbitrary-byte signing.

## Native production key requirements

A non-exportable key requires a new native module. `react-native-keychain` stores passwords, `expo-secure-store` stores strings, and `react-native-quick-crypto` and `@noble/curves` generate software keys. None of them create a Secure Enclave or Android Keystore key, and none return the 64-byte `r || s` signature Kalshi requires. Adding the native module requires a native rebuild (`yarn setup`, then an iOS and Android build).

Replace the `device-p256-salt-v1` implementation behind `createP256DeviceKey` with that native module while keeping the profile and public-material contracts stable. The Engine service must still refuse to run when the selected Venue is off, and JavaScript must remain unable to read the private key.

Production builds must fail closed when the native module is missing. Never fall back to the software key in a release build.

The salt is not the private key. It is sent on requests and must stay paired with this device key. Generate 16 bytes from the platform CSPRNG and store them in the keychain (iOS) or encrypted preferences (Android) with the same lifetime as the key. Delete the salt when the key is deleted. A reinstall creates a new key and a new salt.

Signing must stay silent. Do not require biometrics or a device-credential prompt on each signature, or enrollment, renewal, and every device-signed request would prompt the user.

### iOS Secure Enclave

Swift module, called from React Native:

1. Call `SecKeyCreateRandomKey` with:
   - `kSecAttrKeyType`: `kSecAttrKeyTypeECSECPrimeRandom`
   - `kSecAttrKeySizeInBits`: 256
   - `kSecAttrTokenID`: `kSecAttrTokenIDSecureEnclave`
   - `kSecPrivateKeyAttrs`: `kSecAttrIsPermanent` true, `kSecAttrApplicationTag` `io.metamask.predict.kalshi.device.p256`, access control `kSecAccessControlPrivateKeyUsage` with no user-presence flag
2. `SecKeyCopyExternalRepresentation` on the private key must fail. If it succeeds, the key is exportable and the module must refuse to use it.
3. For the public key, call `SecKeyCopyPublicKey` then `SecKeyCopyExternalRepresentation` to obtain the ANSI X9.63 uncompressed point (65 bytes, `0x04 || X || Y`) and pass those bytes through unchanged.
4. Sign with `SecKeyCreateSignature` and `kSecKeyAlgorithmECDSASignatureMessageX962SHA256`. Pass the message bytes; the algorithm hashes with SHA-256 and returns DER, not raw `r || s`.
5. Convert DER to 64 bytes. Parse the SEQUENCE of two INTEGERs, strip a leading `0x00` on each integer, left-pad to 32 bytes, and concatenate `r || s`.
6. Store 16 bytes of salt from `SecRandomCopyBytes` as its own keychain item, not inside the enclave key.
7. On a device or simulator where the Secure Enclave is unavailable, fail closed in production.

### Android Keystore

Kotlin module:

1. Call `KeyPairGenerator.getInstance("EC", "AndroidKeyStore")`.
2. Build `KeyGenParameterSpec.Builder("io.metamask.predict.kalshi.device.p256", PURPOSE_SIGN)` with:
   - `setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))`
   - `setDigests(KeyProperties.DIGEST_SHA256)`
   - `setUserAuthenticationRequired(false)`
   - try `setIsStrongBoxBacked(true)`, and on `StrongBoxUnavailableException` generate again without StrongBox
3. Keep the private key in the keystore. Never call `getEncoded()` on it. A non-null encoding means the key is exportable; refuse it.
4. `publicKey.encoded` is an X.509 SubjectPublicKeyInfo, not the raw point. Extract the BIT STRING payload and require 65 bytes starting with `0x04`.
5. Sign with `Signature.getInstance("SHA256withECDSA")`. Convert the DER output to 64-byte raw `r || s` using the same conversion as iOS.
6. Store 16 bytes of salt from `SecureRandom` in encrypted preferences under the same alias lifetime.

### Contract checks for the native module

- Public key is 65 bytes, first byte `0x04`, and `p256.utils.isValidPublicKey(bytes, false)` accepts it.
- A signature over a known message is 64 bytes and verifies with Node `crypto.verify('sha256', message, { key, dsaEncoding: 'ieee-p1363' }, signature)`.
- Exporting the private key throws.
- A second call returns the same public key and salt until the app is reinstalled or the key is deleted.
- The profile-bound commitment matches `base64url(SHA-256(publicRaw || salt))` with no padding.
