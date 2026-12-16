/**
 * Deeplink invite sheet through the shared Money preset.
 *
 * yarn jest -c jest.config.view.js app/components/UI/Rewards/components/Money/AcceptInviteSheet.view.test.tsx --runInBand --coverage=false
 */
import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import { capturePendingMoneyReferralCode } from '../../../../../core/DeeplinkManager/utils/capturePendingMoneyReferralCode';
import { handleSocialLeaderboardUrl } from '../../../../../core/DeeplinkManager/handlers/legacy/handleSocialLeaderboardUrl';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import {
  renderRewardsMoneyInviteSheet,
  renderSocialInviteDeeplinkNavigator,
  restoreSocialInviteDeeplinkNavigator,
} from '../../../../../../tests/component-view/renderers/rewardsMoney';
import { referralMeFixture } from '../../../../../../tests/component-view/presets/rewardsMoney';
import { ACCEPT_INVITE_SHEET_TEST_IDS } from './AcceptInviteSheet';

describe('AcceptInviteSheet', () => {
  afterEach(() => {
    restoreSocialInviteDeeplinkNavigator();
  });

  it('keeps the invite open for a regular referrer', async () => {
    const { findByTestId, store } = renderRewardsMoneyInviteSheet({
      persona: 'referrer',
      referralMe: referralMeFixture('referrer', { user_type: 'REGULAR' }),
      pendingReferralCode: 'KOL1',
      referralCode: 'KOL1',
      entryType: 'deeplink',
    });

    expect(
      await findByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it.each([
    [
      'a KOL referrer',
      'referrer',
      referralMeFixture('referrer', { user_type: 'KOL' }),
    ],
    ['a referee', 'referee', referralMeFixture('referee')],
    [
      'a referrer who was also referred',
      'referee',
      referralMeFixture('referrer', { roles: ['REFERRER', 'REFEREE'] }),
    ],
  ] as const)(
    'drops the offered code without an invite for %s',
    async (_label, persona, referralMe) => {
      const { store } = renderRewardsMoneyInviteSheet({
        persona,
        referralMe,
        pendingReferralCode: 'KOL1',
        referralCode: 'KOL1',
        entryType: 'deeplink',
      });

      await waitFor(() => {
        expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
      });
    },
  );

  it('clears the offered deeplink code when the invite is declined', async () => {
    const { findByTestId, getByTestId, queryByTestId, store } =
      renderRewardsMoneyInviteSheet({
        pendingReferralCode: 'KOL1',
        referralCode: 'KOL1',
        entryType: 'deeplink',
      });

    expect(
      await findByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.DECLINE));

    await waitFor(() => {
      expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    });

    expect(store.getState().rewardsMoney.answeredReferralCode).toBe('KOL1');
    expect(
      queryByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('opens the accepted splash and keeps the code pending after an accept', async () => {
    const { findByTestId, getByTestId, store } = renderRewardsMoneyInviteSheet({
      pendingReferralCode: 'KOL1',
      referralCode: 'KOL1',
      entryType: 'deeplink',
    });

    await findByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER);

    // Referral-code validation is debounced 1000ms; Accept stays disabled until it resolves.
    await waitFor(() => {
      expect(
        getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.ACCEPT),
      ).not.toBeDisabled();
    });

    fireEvent.press(getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.ACCEPT));

    // registerReferee must complete before the accepted splash route probe renders.
    expect(
      await findByTestId(
        getRouteProbeTestId(Routes.REWARDS_MONEY_REFERRAL_ACCEPTED_SPLASH_VIEW),
      ),
    ).toBeOnTheScreen();
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('keeps the invite sheet visible without duplicating HOME_TABS and updates the code on a follow-up /social deeplink', async () => {
    const { findByTestId, getByTestId, queryByTestId, navRef, store } =
      renderSocialInviteDeeplinkNavigator();

    act(() => {
      capturePendingMoneyReferralCode(
        new URL('https://link.metamask.io/social?ref=KOL1'),
      );
      handleSocialLeaderboardUrl({ actionPath: '?ref=KOL1' });
    });

    expect(
      await findByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CODE_INPUT).props.value,
    ).toBe('KOL1');

    act(() => {
      capturePendingMoneyReferralCode(
        new URL('https://link.metamask.io/social?tab=following&ref=KOL2'),
      );
      handleSocialLeaderboardUrl({ actionPath: '?tab=following&ref=KOL2' });
    });

    await waitFor(() => {
      expect(
        getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CODE_INPUT).props.value,
      ).toBe('KOL2');
    });

    expect(
      getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();

    const rootRoutes = navRef.getRootState().routes;
    expect(rootRoutes.filter((r) => r.name === Routes.HOME_TABS)).toHaveLength(
      1,
    );
    const homeTabsRoute = rootRoutes.find((r) => r.name === Routes.HOME_TABS);
    const socialTabRoute = homeTabsRoute?.state?.routes.find(
      (r) => r.name === Routes.SOCIAL.TAB,
    );
    expect(socialTabRoute?.params).toEqual({
      source: 'deep_link',
      initialTab: 'following',
    });
    expect(store.getState().rewardsMoney.answeredReferralCode).toBeNull();
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL2');

    // A follow-up /social deeplink without ref keeps the sheet and current code intact.
    act(() => {
      capturePendingMoneyReferralCode(
        new URL('https://link.metamask.io/social'),
      );
      handleSocialLeaderboardUrl({ actionPath: '' });
    });

    expect(
      getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CODE_INPUT).props.value,
    ).toBe('KOL2');
    expect(
      navRef.getRootState().routes.filter((r) => r.name === Routes.HOME_TABS),
    ).toHaveLength(1);

    // Explicitly dismissing the sheet suppresses that code on future navigations,
    // while still allowing a different referral code.
    fireEvent.press(getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CLOSE));

    await waitFor(() => {
      expect(
        queryByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
      ).not.toBeOnTheScreen();
    });
    expect(store.getState().rewardsMoney.answeredReferralCode).toBe('KOL2');
    expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();

    act(() => {
      capturePendingMoneyReferralCode(
        new URL('https://link.metamask.io/social?ref=KOL2'),
      );
      handleSocialLeaderboardUrl({ actionPath: '?ref=KOL2' });
    });

    expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    expect(
      queryByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).not.toBeOnTheScreen();

    act(() => {
      capturePendingMoneyReferralCode(
        new URL('https://link.metamask.io/social?ref=KOL3'),
      );
      handleSocialLeaderboardUrl({ actionPath: '?ref=KOL3' });
    });

    expect(
      await findByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(ACCEPT_INVITE_SHEET_TEST_IDS.CODE_INPUT).props.value,
    ).toBe('KOL3');
  });
});
