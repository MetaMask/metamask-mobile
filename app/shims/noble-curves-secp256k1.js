/**
 * `@noble/curves/secp256k1.js` with a native `getPublicKey`.
 *
 * `@noble/curves` v2 freezes its curve objects, so `shimPerf.js` can no longer
 * assign `secp256k1.getPublicKey` the way it did with v1 (the assignment throws
 * in strict mode). Metro resolves the app's own copy of the module to this file
 * (see `metro.config.js`). Everything is re-exported unchanged except
 * `secp256k1`, which is a copy with `getPublicKey` swapped for the faster
 * C++ implementation from `@metamask/native-utils`.
 *
 * Only the root `@noble/curves` is redirected. Nested copies (other versions
 * pinned by other packages) keep resolving to themselves, since their API can
 * differ. This file's own import resolves to the real module.
 */
import { getPublicKey } from '@metamask/native-utils';
import { secp256k1 as realSecp256k1 } from '@noble/curves/secp256k1.js';

export * from '@noble/curves/secp256k1.js';

export const secp256k1 = Object.freeze({ ...realSecp256k1, getPublicKey });
