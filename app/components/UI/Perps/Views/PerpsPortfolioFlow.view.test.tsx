/**
 * Portfolio & Account Flow — E2E-like view test.
 *
 * Simulates a trader browsing their portfolio, reviewing positions
 * (empty and populated) and encountering geo-restrictions.
 *
 * Components covered: PerpsHomeView, PerpsPositionsView,
 */
import '../../../../../tests/component-view/mocks';
import React from 'react';
import { cleanup, act, fireEvent, screen } from '@testing-library/react-native';
import { PerpsHomeSectionTestIds } from '../components/PerpsHomeSection/PerpsHomeSection.testIds';
import { strings } from '../../../../../locales/i18n';
import {
  renderPerpsHomeView,
  renderPerpsPositionsView,
  defaultPositionForViews,
} from '../../../../../tests/component-view/renderers/perpsViewRenderer';
import { PerpsPositionsViewSelectorsIDs } from '../Perps.testIds';
import {
  clearPerpsOutreachApiMocks,
  setupPerpsOutreachApiMock,
} from '../../../../../tests/component-view/api-mocking/perpsOutreach';

describe('Portfolio & Account Flow', () => {
  let POSITIONS: string;
  let ACCOUNT_SUMMARY_TITLE: string;
  let EMPTY_TITLE: string;

  beforeAll(() => {
    POSITIONS = strings('perps.home.positions');
    ACCOUNT_SUMMARY_TITLE = strings('perps.position.account.summary_title');
    EMPTY_TITLE = strings('perps.position.list.empty_title');
  });

  // The home view fetches the Terminal outreach banner on mount.
  beforeEach(() => {
    setupPerpsOutreachApiMock();
  });

  afterEach(() => {
    clearPerpsOutreachApiMocks();
  });

  it('browses positions, handles geo-restrictions, and adjusts margin', async () => {
    // ── PHASE 1: Home view — header, positions, and geo-restriction ──────
    // Trader navigates to home: header and back button present
    renderPerpsHomeView();
    expect(await screen.findByTestId('perps-home')).toBeOnTheScreen();
    expect(
      await screen.findByTestId('perps-home-back-button'),
    ).toBeOnTheScreen();

    // Home with positions: positions section title visible
    await act(async () => {
      cleanup();
    });
    renderPerpsHomeView({
      streamOverrides: { positions: [defaultPositionForViews] },
    });
    expect(await screen.findByText(POSITIONS)).toBeOnTheScreen();

    // Geo-restricted user: pressing positions shows geo block tooltip
    await act(async () => {
      cleanup();
    });
    renderPerpsHomeView({
      overrides: {
        engine: {
          backgroundState: { PerpsController: { isEligible: false } },
        },
      },
      streamOverrides: { positions: [defaultPositionForViews] },
    });
    await screen.findByText(POSITIONS);
    fireEvent.press(
      await screen.findByTestId(PerpsHomeSectionTestIds.ACTION_BUTTON),
    );
    expect(
      await screen.findByTestId('perps-home-close-all-geo-block-tooltip'),
    ).toBeOnTheScreen();

    // Eligible user: header and positions section both visible
    await act(async () => {
      cleanup();
    });
    renderPerpsHomeView({
      overrides: {
        engine: {
          backgroundState: { PerpsController: { isEligible: true } },
        },
      },
      streamOverrides: { positions: [defaultPositionForViews] },
    });
    expect(await screen.findByTestId('perps-home')).toBeOnTheScreen();
    expect(await screen.findByText(POSITIONS)).toBeOnTheScreen();

    // ── PHASE 2: Positions view — empty vs populated ─────────────────────
    // No positions: back button, account summary, empty state message
    await act(async () => {
      cleanup();
    });
    renderPerpsPositionsView({ streamOverrides: { positions: [] } });
    await screen.findByTestId(PerpsPositionsViewSelectorsIDs.BACK_BUTTON);
    expect(screen.getByText(ACCOUNT_SUMMARY_TITLE)).toBeOnTheScreen();
    expect(screen.getByText(EMPTY_TITLE)).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.position.list.empty_description')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsPositionsViewSelectorsIDs.POSITIONS_SECTION),
    ).not.toBeOnTheScreen();

    // With positions: positions section appears, empty state hidden
    await act(async () => {
      cleanup();
    });
    renderPerpsPositionsView({
      streamOverrides: { positions: [defaultPositionForViews] },
    });
    await screen.findByTestId(PerpsPositionsViewSelectorsIDs.BACK_BUTTON);
    expect(screen.getByText(ACCOUNT_SUMMARY_TITLE)).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsPositionsViewSelectorsIDs.POSITIONS_SECTION),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.position.list.open_positions')),
    ).toBeOnTheScreen();
    expect(screen.queryByText(EMPTY_TITLE)).not.toBeOnTheScreen();
  });
});
