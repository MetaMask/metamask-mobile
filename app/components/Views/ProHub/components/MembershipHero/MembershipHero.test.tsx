import React from 'react';
import { render } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import MembershipHero from './MembershipHero';

describe('MembershipHero', () => {
  it('shows the title, the amount, and the membership value label', () => {
    const { getByTestId } = render(<MembershipHero amount="+$192.34" />);

    expect(getByTestId(ProHubTestIds.HERO_TITLE)).toHaveTextContent(
      strings('pro_hub.title'),
    );
    expect(getByTestId(ProHubTestIds.HERO_VALUE)).toHaveTextContent('+$192.34');
    expect(getByTestId(ProHubTestIds.HERO)).toHaveTextContent(
      strings('pro_hub.membership_value'),
      { exact: false },
    );
  });
});
