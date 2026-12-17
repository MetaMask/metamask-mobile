import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import type { Spec } from '@json-render/core';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { SecurityTabSelectors } from '../SecurityTab.testIds';
import SduiSecurityTab from './SduiSecurityTab';

const SECURITY_SPEC: Spec = {
  root: 'root',
  elements: {
    root: {
      type: 'Stack',
      props: { gap: 24 },
      children: [
        'section-contract-security',
        'security-risk-banner',
        'security-attribution',
      ],
    },
    'section-contract-security': {
      type: 'SecuritySection',
      props: {
        titleKey: 'token_details_v1.security_tab.sections.contract',
        showDivider: false,
        showDetailsAction: true,
      },
      children: ['security-check-no_honeypot'],
    },
    'security-check-no_honeypot': {
      type: 'SecurityCheckRow',
      props: {
        rowKey: 'no_honeypot',
        labelKey: 'token_details_v1.security_tab.checks.no_honeypot',
        outcome: 'fail',
        value: 'Yes',
      },
    },
    'security-risk-banner': {
      type: 'RiskBanner',
      props: {
        riskCount: 2,
        isHighRisk: true,
      },
    },
    'security-attribution': {
      type: 'SecurityAttribution',
      props: {
        provider: 'Blockaid',
      },
    },
  },
};

describe('SduiSecurityTab', () => {
  it('renders contract check rows and risk banner and dispatches actions', async () => {
    const onExplain = jest.fn();
    const onOpenContractDetails = jest.fn();
    const onExplainAttribution = jest.fn();

    const { getByText, getByTestId } = renderWithProvider(
      <SduiSecurityTab
        spec={SECURITY_SPEC}
        onExplain={onExplain}
        onOpenContractDetails={onOpenContractDetails}
        onExplainAttribution={onExplainAttribution}
      />,
    );

    expect(getByText('Yes')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId(SecurityTabSelectors.RISK_BANNER));
    });

    expect(onOpenContractDetails).toHaveBeenCalledTimes(1);
  });
});
