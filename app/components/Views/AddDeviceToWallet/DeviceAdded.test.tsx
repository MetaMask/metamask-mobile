import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import DeviceAdded from './DeviceAdded';

jest.mock(
  '../../../component-library/components-temp/HeaderStandardGlass',
  () => {
    const ReactNative = jest.requireActual('react-native');
    return ({
      onBack,
      backButtonProps,
    }: {
      onBack?: () => void;
      backButtonProps?: { onPress?: () => void; testID?: string };
    }) => (
      <ReactNative.View>
        <ReactNative.TouchableOpacity
          testID={backButtonProps?.testID ?? 'button-icon'}
          onPress={backButtonProps?.onPress ?? onBack}
        />
      </ReactNative.View>
    );
  },
);

const renderDeviceAdded = (onCancel = jest.fn()) =>
  renderWithProvider(<DeviceAdded onCancel={onCancel} />, {
    state: {},
  });

describe('DeviceAdded', () => {
  it('renders waiting copy and loader', () => {
    const { getByText, getByTestId } = renderDeviceAdded();

    expect(getByTestId('device-added-loader')).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.waiting_for_extension')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('app_settings.add_device.waiting_for_extension_description'),
      ),
    ).toBeOnTheScreen();
  });

  it('calls onCancel when back is pressed', () => {
    const onCancel = jest.fn();
    const { getByTestId } = renderDeviceAdded(onCancel);

    fireEvent.press(getByTestId('button-icon'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
