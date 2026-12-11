import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { UserActionType } from '../../../../../actions/user/types';
import {
  ChartSettingsProvider,
  useChartSettings,
} from './ChartSettingsContext';
import { ChartSettingsSheetHost } from './ChartSettingsSheet';
import { ChartSettingsSheetSelectorsIDs } from './ChartSettingsSheet.testIds';
import { getTokenOverviewChartHeight } from '../tokenOverviewChart.constants';

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useDispatch: () => mockDispatch,
}));

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

/** Exposes the shared values so tests can assert what the chart would draw. */
let latestSettings: ReturnType<typeof useChartSettings> = null;
const OpenButton = () => {
  latestSettings = useChartSettings();
  return (
    <Pressable testID="open-chart-settings" onPress={latestSettings?.openSheet}>
      <Text>open</Text>
    </Pressable>
  );
};

const renderSheet = () =>
  renderWithProvider(
    <ChartSettingsProvider>
      <OpenButton />
      <ChartSettingsSheetHost />
    </ChartSettingsProvider>,
    { state: { user: { tokenOverviewChartHeightRatio: 0.3 } } },
  );

const openSheet = (utils: ReturnType<typeof renderSheet>) =>
  fireEvent.press(utils.getByTestId('open-chart-settings'));

/** The MMDS Slider, to drive its drag callbacks. */
const getSlider = (utils: ReturnType<typeof renderSheet>) =>
  utils.getByTestId(ChartSettingsSheetSelectorsIDs.HEIGHT_SLIDER);

const getHeightValue = (utils: ReturnType<typeof renderSheet>) =>
  utils.getByTestId(ChartSettingsSheetSelectorsIDs.HEIGHT_VALUE);

describe('ChartSettingsSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
  });

  it('renders nothing until opened', () => {
    const utils = renderSheet();

    expect(
      utils.queryByTestId(ChartSettingsSheetSelectorsIDs.SHEET),
    ).toBeNull();
  });

  it('shows the title and the saved height when opened', () => {
    const utils = renderSheet();

    openSheet(utils);

    expect(
      utils.getByText(strings('asset_overview.chart_settings.title')),
    ).toBeOnTheScreen();
    expect(getHeightValue(utils)).toHaveTextContent(
      strings('asset_overview.chart_settings.height_value', { percent: 30 }),
    );
  });

  it('resizes the chart live on capable devices and saves on release', async () => {
    const utils = renderSheet();
    openSheet(utils);
    const slider = getSlider(utils);

    fireEvent(
      utils.getByTestId(ChartSettingsSheetSelectorsIDs.HEIGHT_CONTROL),
      'touchStart',
    );
    await act(async () => {
      fireEvent(slider, 'valueChange', 0.45);
    });

    expect(latestSettings?.chartHeight.value).toBe(
      getTokenOverviewChartHeight(0.45),
    );
    expect(latestSettings?.outlineOpacity.value).toBe(0);
    expect(getHeightValue(utils)).toHaveTextContent(
      strings('asset_overview.chart_settings.height_value', { percent: 45 }),
    );
    expect(mockDispatch).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent(slider, 'dragEnd', 0.45);
    });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: UserActionType.SET_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
      payload: { ratio: 0.45 },
    });
  });

  it('shows the outline preview on LOW hardware and hides it on release', async () => {
    jest.mocked(getHardwareTier).mockReturnValue('LOW');
    const utils = renderSheet();
    openSheet(utils);
    const slider = getSlider(utils);

    fireEvent(
      utils.getByTestId(ChartSettingsSheetSelectorsIDs.HEIGHT_CONTROL),
      'touchStart',
    );
    await act(async () => {
      fireEvent(slider, 'valueChange', 0.5);
    });

    expect(latestSettings?.outlineOpacity.value).toBe(1);
    expect(latestSettings?.outlineHeight.value).toBe(
      getTokenOverviewChartHeight(0.5),
    );
    expect(latestSettings?.chartHeight.value).toBe(
      getTokenOverviewChartHeight(0.3),
    );

    await act(async () => {
      fireEvent(slider, 'dragEnd', 0.5);
    });

    expect(latestSettings?.outlineOpacity.value).toBe(0);
    expect(mockDispatch).toHaveBeenCalledWith({
      type: UserActionType.SET_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
      payload: { ratio: 0.5 },
    });
  });

  it('closes from the header close button', async () => {
    const utils = renderSheet();
    openSheet(utils);

    fireEvent.press(
      utils.getByTestId(ChartSettingsSheetSelectorsIDs.CLOSE_BUTTON),
    );

    await waitFor(() =>
      expect(
        utils.queryByTestId(ChartSettingsSheetSelectorsIDs.SHEET),
      ).toBeNull(),
    );
  });
});
