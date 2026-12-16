import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import ResumeMembershipSheet from './ResumeMembershipSheet';
import { ResumeMembershipSheetTestIds } from './ResumeMembershipSheet.testIds';
import { strings } from '../../../../../../locales/i18n';

const mockBottomSheetProps = jest.fn();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { View: MockView } = jest.requireActual('react-native');
  return {
    ...actual,
    BottomSheet: (props: { children: React.ReactNode; testID?: string }) => {
      mockBottomSheetProps(props);
      return <MockView testID={props.testID}>{props.children}</MockView>;
    },
  };
});

const PREMIUM_APY = '7%';
const CASHBACK_RATE = '3%';

const renderSheet = () => {
  const onClose = jest.fn();
  const utils = render(
    <ResumeMembershipSheet
      apy={PREMIUM_APY}
      rate={CASHBACK_RATE}
      onClose={onClose}
    />,
  );
  return { ...utils, onClose };
};

describe('ResumeMembershipSheet', () => {
  beforeEach(() => {
    mockBottomSheetProps.mockClear();
  });

  it('renders the title and description with APY and cashback rate', () => {
    const { getByTestId } = renderSheet();

    expect(getByTestId(ResumeMembershipSheetTestIds.TITLE)).toHaveTextContent(
      strings('pro_hub.membership.resume_sheet.title'),
    );
    expect(getByTestId(ResumeMembershipSheetTestIds.TITLE)).toHaveProp(
      'accessibilityRole',
      'header',
    );
    expect(
      getByTestId(ResumeMembershipSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      strings('pro_hub.membership.resume_sheet.description', {
        apy: PREMIUM_APY,
        rate: CASHBACK_RATE,
      }),
    );
  });

  it('calls onClose when the primary button is pressed', () => {
    const { getByTestId, onClose } = renderSheet();

    fireEvent.press(getByTestId(ResumeMembershipSheetTestIds.BUTTON));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes onClose as goBack to BottomSheet', () => {
    const { onClose } = renderSheet();

    expect(mockBottomSheetProps).toHaveBeenCalledWith(
      expect.objectContaining({ goBack: onClose }),
    );
  });
});
