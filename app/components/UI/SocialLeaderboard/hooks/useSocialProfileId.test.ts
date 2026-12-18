import { renderHook } from '@testing-library/react-native';
import { useSocialScope, useSocialSessionPending } from '#app/core/Social';
import { useSocialProfileId } from './useSocialProfileId';

jest.mock('#app/core/Social', () => ({
  useSocialScope: jest.fn(),
  useSocialSessionPending: jest.fn(),
}));

describe('useSocialProfileId', () => {
  it.each([
    { state: 'signed out', ready: false, pending: false, id: null },
    { state: 'resolving', ready: false, pending: true, id: null },
    { state: 'locked', ready: false, pending: false, id: 'viewer' },
    { state: 'signed in', ready: true, pending: false, id: 'viewer' },
  ])('projects the viewer when $state', ({ ready, pending, id }) => {
    jest
      .mocked(useSocialScope)
      .mockReturnValue({ generation: 1, profileId: id, ready });
    jest.mocked(useSocialSessionPending).mockReturnValue(pending);

    const { result } = renderHook(useSocialProfileId);

    expect(result.current).toEqual({
      profileId: ready ? 'viewer' : undefined,
      isLoading: pending,
    });
  });
});
