import { renderHook } from '@testing-library/react-native';
import {
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
} from '#app/core/Social';
import { useSocialProfileId } from './useSocialProfileId';

jest.mock('#app/core/Social', () => ({
  useSocialReady: jest.fn(),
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
    jest.mocked(useSocialScope).mockReturnValue(['social', 1, id]);
    jest.mocked(useSocialReady).mockReturnValue(ready);
    jest.mocked(useSocialSessionPending).mockReturnValue(pending);

    const { result } = renderHook(useSocialProfileId);

    expect(result.current).toEqual({
      profileId: ready ? 'viewer' : undefined,
      isLoading: pending,
    });
  });
});
