import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import MicaKycFormLayout from './MicaKycFormLayout';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn() }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
  I18nEvents: { addListener: jest.fn() },
}));

jest.mock(
  '../../../../../component-library/components-temp/HeaderStandardGlass',
  () => jest.fn(() => null),
);

jest.mock('../../components/PoweredByTransak', () => jest.fn(() => null));

type LayoutProps = React.ComponentProps<typeof MicaKycFormLayout>;

const renderLayout = (props: Partial<LayoutProps> = {}) =>
  render(
    <MicaKycFormLayout
      headerTitle="Header"
      title="Title"
      subtitle="Subtitle"
      error={null}
      loading={false}
      isSubmitDisabled={false}
      onSubmit={jest.fn()}
      {...props}
    >
      <Text>child</Text>
    </MicaKycFormLayout>,
  );

describe('MicaKycFormLayout', () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    announceSpy.mockRestore();
  });

  it('does not announce anything when there is no error', () => {
    renderLayout();

    expect(announceSpy).not.toHaveBeenCalled();
  });

  it('announces the error for screen readers when it appears', () => {
    const { rerender, getByText } = renderLayout();

    rerender(
      <MicaKycFormLayout
        headerTitle="Header"
        title="Title"
        subtitle="Subtitle"
        error="Something went wrong"
        loading={false}
        isSubmitDisabled={false}
        onSubmit={jest.fn()}
      >
        <Text>child</Text>
      </MicaKycFormLayout>,
    );

    expect(getByText('Something went wrong')).toBeOnTheScreen();
    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith('Something went wrong');
  });

  it('announces an error that is present on first render once', () => {
    renderLayout({ error: 'Initial failure' });

    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith('Initial failure');
  });
});
