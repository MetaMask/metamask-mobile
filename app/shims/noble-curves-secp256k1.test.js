/* eslint-disable import-x/no-extraneous-dependencies */
import { secp256k1 as realSecp256k1 } from '@noble/curves/secp256k1.js';

const mockNativeGetPublicKey = jest.fn();

jest.mock('@metamask/native-utils', () => ({
  getPublicKey: (...args) => mockNativeGetPublicKey(...args),
}));

// eslint-disable-next-line import-x/first
import { secp256k1 } from './noble-curves-secp256k1';

describe('noble-curves-secp256k1 shim', () => {
  it('routes getPublicKey to the native implementation', () => {
    // Arrange
    const privateKey = new Uint8Array(32).fill(1);
    const nativeResult = new Uint8Array([1, 2, 3]);
    mockNativeGetPublicKey.mockReturnValue(nativeResult);

    // Act
    const result = secp256k1.getPublicKey(privateKey, true);

    // Assert
    expect(result).toBe(nativeResult);
    expect(mockNativeGetPublicKey).toHaveBeenCalledWith(privateKey, true);
  });

  it('keeps every other secp256k1 member from the real module', () => {
    // Arrange
    const { getPublicKey: _real, ...realMembers } = realSecp256k1;

    // Act / Assert
    for (const [name, value] of Object.entries(realMembers)) {
      expect(secp256k1[name]).toBe(value);
    }
  });

  it('is frozen like the real module', () => {
    expect(Object.isFrozen(secp256k1)).toBe(true);
  });
});
