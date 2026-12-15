import { act, fireEvent, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import type { SocialV1FeedAuthor } from '../types';
import { TRADER_STAT_ROTATION_MS } from '../utils/traderStats';
import { SocialFeedSurfaceProvider } from '../SocialFeedSurface';
import SocialTraderIdentityRow from './SocialTraderIdentityRow';
import { SocialTraderIdentityRowSelectorsIDs } from './SocialTraderIdentityRow.testIds';
import { X_TRUST_MARK_TEST_ID } from './XTrustMark';

jest.mock('./TraderAvatar', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      testID,
      imageUrl,
      address,
      profileId,
    }: {
      testID?: string;
      imageUrl?: string | null;
      address?: string;
      profileId?: string;
    }) => (
      <MockView
        testID={testID}
        imageUrl={imageUrl}
        address={address}
        profileId={profileId}
      />
    ),
  };
});

const dolphinAuthor = (): SocialV1FeedAuthor => ({
  id: 'profile-alice',
  username: 'cented',
  address: '0x1111111111111111111111111111111111111111',
  avatarUri: null,
  winRatePercent: 56,
  pnl30d: 50_000,
  followerCount: 1_200,
});

const authorWithoutStats = (): SocialV1FeedAuthor => ({
  id: 'profile-empty',
  username: 'ghost',
  winRatePercent: null,
  pnl30d: null,
  followerCount: null,
});

describe('SocialTraderIdentityRow', () => {
  const onMorePress = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the handle and 30-day P&L without a verified badge or mock marker', () => {
    renderWithProvider(
      <SocialFeedSurfaceProvider showMockedFields>
        <SocialTraderIdentityRow
          author={dolphinAuthor()}
          handle="cented"
          imageUrl={null}
          timestampMs={Date.now()}
          recyclingKey="row-1"
          onMorePress={onMorePress}
        />
      </SocialFeedSurfaceProvider>,
    );

    expect(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.HANDLE),
    ).toHaveTextContent('cented');
    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.VERIFIED_BADGE),
    ).toBeNull();
    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.MOCK_MARKER),
    ).toBeNull();
    expect(screen.queryByText('*')).toBeNull();
    expect(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.TRADER_STAT),
    ).toHaveTextContent('$50K P&L (30d)');
  });

  it('leaves 12px between the avatar and the content column', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        imageUrl={null}
        timestampMs={Date.now()}
        recyclingKey="row-1"
        onMorePress={onMorePress}
      />,
    );

    expect(
      StyleSheet.flatten(
        screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.CONTAINER).props
          .style,
      ),
    ).toEqual(expect.objectContaining({ gap: 12 }));
  });

  it('omits the invented verified badge when the surface has not opted in', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        imageUrl={null}
        timestampMs={Date.now()}
        recyclingKey="row-1"
        onMorePress={onMorePress}
      />,
    );

    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.VERIFIED_BADGE),
    ).toBeNull();
    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.MOCK_MARKER),
    ).toBeNull();
    expect(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.HANDLE),
    ).toHaveTextContent('cented');
  });

  it('renders the X mark when the author is connected to X', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={{ ...dolphinAuthor(), xHandle: 'DrrrCrypto' }}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-x"
        onMorePress={onMorePress}
        onIdentityPress={jest.fn()}
        testIDs={{ identityPress: 'identity-press' }}
      />,
    );

    expect(screen.getByTestId(X_TRUST_MARK_TEST_ID)).toBeOnTheScreen();
  });

  it('omits the X mark when the author has no X handle', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-no-x"
        onMorePress={onMorePress}
      />,
    );

    expect(screen.queryByTestId(X_TRUST_MARK_TEST_ID)).toBeNull();
  });

  it('renders the verified badge when the author is verified', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={{ ...dolphinAuthor(), verified: true }}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-verified"
        onMorePress={onMorePress}
      />,
    );

    expect(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.VERIFIED_BADGE),
    ).toBeOnTheScreen();
  });

  it('omits the verified badge when the author is not verified', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-unverified"
        onMorePress={onMorePress}
      />,
    );

    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.VERIFIED_BADGE),
    ).toBeNull();
  });

  it('omits the stat line when the trader has no stats', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={authorWithoutStats()}
        handle="ghost"
        timestampMs={Date.now()}
        recyclingKey="row-2"
        onMorePress={onMorePress}
      />,
    );

    expect(
      screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.TRADER_STAT),
    ).toBeNull();
  });

  it('calls onMorePress from the overflow button', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-3"
        onMorePress={onMorePress}
      />,
    );

    fireEvent.press(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.MORE),
    );

    expect(onMorePress).toHaveBeenCalledTimes(1);
  });

  it('calls onIdentityPress when the identity is pressed', () => {
    const onIdentityPress = jest.fn();

    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-4"
        onMorePress={onMorePress}
        onIdentityPress={onIdentityPress}
        testIDs={{ identityPress: 'identity-press' }}
      />,
    );

    fireEvent.press(screen.getByTestId('identity-press'));

    expect(onIdentityPress).toHaveBeenCalledTimes(1);
  });

  it('passes the wallet address and profile id to the avatar', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        imageUrl={null}
        timestampMs={Date.now()}
        recyclingKey="row-5"
        onMorePress={onMorePress}
      />,
    );

    const avatar = screen.getByTestId(
      SocialTraderIdentityRowSelectorsIDs.AVATAR,
    );
    expect(avatar.props.address).toBe(
      '0x1111111111111111111111111111111111111111',
    );
    expect(avatar.props.profileId).toBe('profile-alice');
    expect(avatar.props.imageUrl).toBeNull();
  });

  it('passes the profile id when the author has no wallet address', () => {
    renderWithProvider(
      <SocialTraderIdentityRow
        author={authorWithoutStats()}
        handle="ghost"
        imageUrl={null}
        timestampMs={Date.now()}
        recyclingKey="row-6"
        onMorePress={onMorePress}
      />,
    );

    const avatar = screen.getByTestId(
      SocialTraderIdentityRowSelectorsIDs.AVATAR,
    );
    expect(avatar.props.address).toBeUndefined();
    expect(avatar.props.profileId).toBe('profile-empty');
  });

  describe('inline stat display', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows win rate, a dot, then P&L, without followers', () => {
      renderWithProvider(
        <SocialTraderIdentityRow
          author={dolphinAuthor()}
          handle="cented"
          timestampMs={Date.now()}
          recyclingKey="row-inline"
          onMorePress={onMorePress}
          statDisplay="inline"
        />,
      );

      const statLine = screen.getByTestId(
        SocialTraderIdentityRowSelectorsIDs.TRADER_STAT,
      );
      expect(statLine).toHaveTextContent('56% win rate·$50K P&L (30d)', {
        exact: true,
      });
      expect(statLine).not.toHaveTextContent('followers');
    });

    it('does not rotate off the first stat', () => {
      renderWithProvider(
        <SocialTraderIdentityRow
          author={dolphinAuthor()}
          handle="cented"
          timestampMs={Date.now()}
          recyclingKey="row-inline-static"
          onMorePress={onMorePress}
          statDisplay="inline"
        />,
      );

      act(() => {
        jest.advanceTimersByTime(TRADER_STAT_ROTATION_MS * 3);
      });

      expect(
        screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.TRADER_STAT),
      ).toHaveTextContent('56% win rate·$50K P&L (30d)', { exact: true });
    });

    it('omits the stat line when the trader has no stats', () => {
      renderWithProvider(
        <SocialTraderIdentityRow
          author={authorWithoutStats()}
          handle="ghost"
          timestampMs={Date.now()}
          recyclingKey="row-inline-empty"
          onMorePress={onMorePress}
          statDisplay="inline"
        />,
      );

      expect(
        screen.queryByTestId(SocialTraderIdentityRowSelectorsIDs.TRADER_STAT),
      ).toBeNull();
    });
  });

  it('rotates the stats by default', () => {
    jest.useFakeTimers();
    renderWithProvider(
      <SocialTraderIdentityRow
        author={dolphinAuthor()}
        handle="cented"
        timestampMs={Date.now()}
        recyclingKey="row-rotating"
        onMorePress={onMorePress}
      />,
    );

    act(() => {
      jest.advanceTimersByTime(TRADER_STAT_ROTATION_MS);
    });

    expect(
      screen.getByTestId(SocialTraderIdentityRowSelectorsIDs.TRADER_STAT),
    ).toHaveTextContent('1.2K followers');
    jest.useRealTimers();
  });
});
