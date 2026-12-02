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
    expect(getByTestId('button-icon')).toBeOnTheScreen();
  });

  it('calls onCancel when back is pressed', () => {
    const onCancel = jest.fn();
    const { getByTestId } = renderDeviceAdded(onCancel);

    fireEvent.press(getByTestId('button-icon'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
