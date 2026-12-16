import React, { type ReactElement } from 'react';
import { fireEvent, type RenderResult } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import DeviceAdded from './DeviceAdded';

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactNative = jest.requireActual('react-native');

  return {
    ...actual,
    HeaderStandard: ({
      onBack,
      backButtonProps,
    }: {
      onBack?: () => void;
      backButtonProps?: { onPress?: () => void; testID?: string };
    }): ReactElement => (
      <ReactNative.View>
        <ReactNative.TouchableOpacity
          testID={backButtonProps?.testID ?? 'button-icon'}
          onPress={backButtonProps?.onPress ?? onBack}
        />
      </ReactNative.View>
    ),
  };
});

const renderDeviceAdded = (onCancel = jest.fn()): RenderResult =>
  renderWithProvider(<DeviceAdded onCancel={onCancel} />, {
    state: {},
  });

describe('DeviceAdded', () => {
  it('renders the waiting for extension screen', () => {
    const { getByText, getByTestId, queryByText } = renderDeviceAdded();

    expect(getByTestId('extension-handoff-animation')).toBeOnTheScreen();
    expect(getByTestId('extension-handoff-fox')).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.waiting_for_extension')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('app_settings.add_device.waiting_for_extension_description'),
      ),
    ).toBeOnTheScreen();
    expect(queryByText(/step 3 of 3/iu)).not.toBeOnTheScreen();
    expect(getByTestId('device-added-back-button')).toBeOnTheScreen();
  });

  it('calls onCancel when back is pressed', () => {
    const onCancel = jest.fn();
    const { getByTestId } = renderDeviceAdded(onCancel);

    fireEvent.press(getByTestId('device-added-back-button'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
