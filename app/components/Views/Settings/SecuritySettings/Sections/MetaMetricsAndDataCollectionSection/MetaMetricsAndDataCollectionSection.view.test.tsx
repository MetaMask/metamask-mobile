/**
 * Component View tests for the Settings marketing-consent toggle
 * (MetaMetricsAndDataCollectionSection) of a social-login (seedless) user.
 *
 * The local choice is the source of truth for marketing consent. Nothing is
 * read from or written to the auth server; the auth-server network guard fails
 * the test on any unexpected request.
 *
 * Run: yarn jest -c jest.config.view.js MetaMetricsAndDataCollectionSection.view.test.tsx --runInBand
 */
import '../../../../../../../tests/component-view/mocks';
import { fireEvent, waitFor } from '@testing-library/react-native';
import {
  clearSeedlessAuthServerMocks,
  setupSeedlessAuthServerMocks,
} from '../../../../../../../tests/component-view/api-mocking/seedless-onboarding';
import { findTrackedEvent } from '../../../../../../../tests/component-view/helpers/analytics';
import { renderSecuritySettingsMarketingSection } from '../../../../../../../tests/component-view/renderers/seedlessOnboarding';
import { describeForPlatforms } from '../../../../../../../tests/component-view/platform';
import { SecurityPrivacyViewSelectorsIDs } from '../../SecurityPrivacyView.testIds';
import Routes from '../../../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { analytics } from '../../../../../../util/analytics/analytics';
import { UserProfileProperty } from '../../../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import type { DeepPartial } from '../../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../../reducers';

/**
 * The RN Switch host element differs per platform in the jest tree:
 * iOS renders RCTSwitch (props.value), Android renders AndroidSwitch
 * (props.on). Read the rendered toggle position from whichever prop the
 * host carries.
 */
interface SwitchHostElement {
  props: { value?: boolean; on?: boolean };
}

const renderedSwitchValue = (
  switchElement: SwitchHostElement,
): boolean | undefined => switchElement.props.value ?? switchElement.props.on;

describeForPlatforms(
  'MetaMetricsAndDataCollectionSection — social login marketing consent',
  () => {
    afterEach(() => {
      clearSeedlessAuthServerMocks();
    });

    it('keeps the local opt-out across a remount without calling the auth server', async () => {
      setupSeedlessAuthServerMocks();
      const screen = renderSecuritySettingsMarketingSection({
        dataCollectionForMarketing: true,
      });

      const marketingSwitch = screen.getByTestId(
        SecurityPrivacyViewSelectorsIDs.DATA_COLLECTION_SWITCH,
      );
      expect(renderedSwitchValue(marketingSwitch)).toBe(true);

      fireEvent(marketingSwitch, 'valueChange', false);

      await waitFor(() => {
        expect(
          screen.store.getState().security.dataCollectionForMarketing,
        ).toBe(false);
      });

      await screen.findByTestId(`route-${Routes.MODAL.ROOT_MODAL_FLOW}`);

      // Relaunch: the section remounts on the restored local state.
      const persistedState = screen.store.getState();
      screen.unmount();

      const remounted = renderSecuritySettingsMarketingSection({
        overrides: persistedState as DeepPartial<RootState>,
      });

      expect(
        remounted.store.getState().security.dataCollectionForMarketing,
      ).toBe(false);
    });
  },
);

/**
 * The consent-signal AND gate: marketing consent stores locally regardless of
 * MetaMetrics, but the consent signal only goes out while MetaMetrics is on.
 */
describeForPlatforms(
  'MetaMetricsAndDataCollectionSection — consent signal gate',
  () => {
    let identifySpy: jest.SpyInstance;
    let trackEventSpy: jest.SpyInstance;

    beforeEach(() => {
      jest.clearAllMocks();
      identifySpy = jest.spyOn(analytics, 'identify');
      trackEventSpy = jest.spyOn(analytics, 'trackEvent');
    });

    afterEach(() => {
      clearSeedlessAuthServerMocks();
      identifySpy.mockRestore();
      trackEventSpy.mockRestore();
    });

    it('stores consent without sending consent signals while MetaMetrics is off', async () => {
      setupSeedlessAuthServerMocks();
      const screen = renderSecuritySettingsMarketingSection({
        dataCollectionForMarketing: false,
        overrides: {
          engine: {
            backgroundState: {
              AnalyticsController: { optedIn: false },
            },
          },
        },
      });

      const marketingSwitch = screen.getByTestId(
        SecurityPrivacyViewSelectorsIDs.DATA_COLLECTION_SWITCH,
      );
      fireEvent(marketingSwitch, 'valueChange', true);

      await waitFor(() => {
        expect(
          screen.store.getState().security.dataCollectionForMarketing,
        ).toBe(true);
      });
      expect(identifySpy).not.toHaveBeenCalled();
      expect(
        findTrackedEvent(
          trackEventSpy,
          MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED.category,
        ),
      ).toBeUndefined();
    });

    it('sends the consent signal when MetaMetrics is on', async () => {
      setupSeedlessAuthServerMocks();
      const screen = renderSecuritySettingsMarketingSection({
        dataCollectionForMarketing: false,
      });

      const marketingSwitch = screen.getByTestId(
        SecurityPrivacyViewSelectorsIDs.DATA_COLLECTION_SWITCH,
      );
      fireEvent(marketingSwitch, 'valueChange', true);

      await waitFor(() => {
        expect(
          screen.store.getState().security.dataCollectionForMarketing,
        ).toBe(true);
      });
      expect(identifySpy).toHaveBeenCalledWith({
        [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
      });
      expect(
        findTrackedEvent(
          trackEventSpy,
          MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED.category,
        ),
      ).toMatchObject({
        properties: expect.objectContaining({
          [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
          location: 'settings',
          updated_after_onboarding: true,
        }),
      });
    });
  },
);
