import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Modal, Platform, Text, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { BottomSheet } from '@metamask/design-system-react-native';
import ModalSafeAreaProvider from '../../../component-library/components-temp/ModalSafeAreaProvider';
import renderWithProvider from '../../../util/test/renderWithProvider';
import MarketingConsentSheet from './MarketingConsentSheet';
import { strings } from '../../../../locales/i18n';

const TEST_ID = 'marketing-consent-sheet';

const renderSheet = (onConfirm: () => Promise<void>) => {
  const onDismiss = jest.fn();
  const utils = renderWithProvider(
    <MarketingConsentSheet
      title="Title"
      description={<Text>Description</Text>}
      confirmLabel="Turn on"
      onConfirm={onConfirm}
      onDismiss={onDismiss}
      testID={TEST_ID}
    />,
  );
  return { ...utils, onDismiss };
};

describe('MarketingConsentSheet', () => {
  const originalPlatformOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalPlatformOS;
  });

  it('renders the title, description and actions', () => {
    const { getByText } = renderSheet(jest.fn());

    expect(getByText('Title')).toBeOnTheScreen();
    expect(getByText('Description')).toBeOnTheScreen();
    expect(getByText('Turn on')).toBeOnTheScreen();
    expect(
      getByText(strings('marketing_consent_sheet.cancel')),
    ).toBeOnTheScreen();
  });

  it('closes once the choice is saved', async () => {
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    const { getByTestId, onDismiss } = renderSheet(onConfirm);

    fireEvent.press(getByTestId(`${TEST_ID}-confirm`));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('stays open with an announced error when saving fails', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const onConfirm = jest.fn().mockRejectedValue(new Error('AUS error'));
    const { getByTestId, findByTestId, onDismiss } = renderSheet(onConfirm);

    fireEvent.press(getByTestId(`${TEST_ID}-confirm`));

    const error = await findByTestId(`${TEST_ID}-error`);
    expect(error).toBeOnTheScreen();
    expect(error.props.accessibilityRole).toBe('alert');
    expect(announce).toHaveBeenCalledWith(
      strings('marketing_consent_sheet.error'),
    );
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('closes without saving on cancel', async () => {
    const onConfirm = jest.fn();
    const { getByTestId, onDismiss } = renderSheet(onConfirm);

    fireEvent.press(getByTestId(`${TEST_ID}-cancel`));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('presents inside a transparent overFullScreen Modal above underlying sheets on Android', () => {
    Platform.OS = 'android';
    const onDismiss = jest.fn();

    const {
      UNSAFE_getByType: getByType,
      UNSAFE_queryByType: queryByType,
      getByTestId,
    } = renderWithProvider(
      <View>
        <BottomSheet testID="underlying-sheet">
          <Text>Reset wallet</Text>
        </BottomSheet>
        <MarketingConsentSheet
          title="Turn off personalized updates"
          description={<Text>Description</Text>}
          confirmLabel="Turn off"
          onConfirm={jest.fn()}
          onDismiss={onDismiss}
          testID={TEST_ID}
        />
      </View>,
    );

    expect(queryByType(FullWindowOverlay)).toBeNull();
    const modal = getByType(Modal);
    expect(modal.props).toEqual(
      expect.objectContaining({
        visible: true,
        transparent: true,
        statusBarTranslucent: true,
        presentationStyle: 'overFullScreen',
      }),
    );
    expect(queryByType(ModalSafeAreaProvider)).not.toBeNull();
    expect(getByTestId('underlying-sheet')).toBeOnTheScreen();
    expect(getByTestId(TEST_ID)).toBeOnTheScreen();
    expect(modal.findByProps({ testID: TEST_ID })).toBeTruthy();

    act(() => {
      modal.props.onRequestClose();
    });

    expect(onDismiss).toHaveBeenCalled();
  });

  it('presents inside a FullWindowOverlay above underlying sheets on iOS', () => {
    Platform.OS = 'ios';

    const {
      UNSAFE_getByType: getByType,
      UNSAFE_queryByType: queryByType,
      getByTestId,
    } = renderWithProvider(
      <View>
        <BottomSheet testID="underlying-sheet">
          <Text>Reset wallet</Text>
        </BottomSheet>
        <MarketingConsentSheet
          title="Turn off personalized updates"
          description={<Text>Description</Text>}
          confirmLabel="Turn off"
          onConfirm={jest.fn()}
          onDismiss={jest.fn()}
          testID={TEST_ID}
        />
      </View>,
    );

    expect(queryByType(Modal)).toBeNull();
    const overlay = getByType(FullWindowOverlay);
    expect(getByTestId('underlying-sheet')).toBeOnTheScreen();
    expect(getByTestId(TEST_ID)).toBeOnTheScreen();
    expect(overlay.findByProps({ testID: TEST_ID })).toBeTruthy();
  });

  it('ignores Android back dismissal while a save is in flight', async () => {
    Platform.OS = 'android';
    let resolveConfirm: (() => void) | undefined;
    const onConfirm = jest.fn(
      async () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const {
      UNSAFE_getByType: getByType,
      getByTestId,
      onDismiss,
    } = renderSheet(onConfirm);

    fireEvent.press(getByTestId(`${TEST_ID}-confirm`));
    act(() => {
      getByType(Modal).props.onRequestClose();
    });

    expect(onDismiss).not.toHaveBeenCalled();

    await act(async () => {
      resolveConfirm?.();
    });
    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
  });
});
