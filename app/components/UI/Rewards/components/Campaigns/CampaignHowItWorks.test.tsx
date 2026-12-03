import React from 'react';
import { render } from '@testing-library/react-native';
import type { Json } from '@metamask/utils';
import CampaignHowItWorks, {
  CAMPAIGN_HOW_IT_WORKS_TEST_IDS,
} from './CampaignHowItWorks';
import type { CampaignHowItWorks as CampaignHowItWorksData } from '../../../../../core/Engine/controllers/rewards-controller/types';

jest.mock('@metamask/design-system-twrnc-preset', () => {
  const tw = (..._args: unknown[]) => ({});
  tw.style = jest.fn(() => ({}));
  return { useTailwind: () => tw };
});

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    const translations: Record<string, string> = {
      'rewards.campaign_details.how_it_works': 'How it works',
    };
    return translations[key] || key;
  },
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));

const makeRichText = (text: string): Json => ({
  nodeType: 'document',
  data: {},
  content: [
    {
      nodeType: 'paragraph',
      data: {},
      content: [{ nodeType: 'text', value: text, marks: [], data: {} }],
    },
  ],
});

const createHowItWorks = (
  overrides: Partial<CampaignHowItWorksData> = {},
): CampaignHowItWorksData => ({
  title: 'How it works',
  description: 'Hold tokens to earn rewards',
  steps: [
    {
      iconName: 'star',
      title: 'Step 1',
      description: makeRichText('Do step 1'),
    },
  ],
  ...overrides,
});

describe('CampaignHowItWorks', () => {
  it('renders the container', () => {
    const { getByTestId } = render(
      <CampaignHowItWorks howItWorks={createHowItWorks()} />,
    );
    expect(getByTestId(CAMPAIGN_HOW_IT_WORKS_TEST_IDS.CONTAINER)).toBeDefined();
  });

  it('renders the title', () => {
    const { getByTestId } = render(
      <CampaignHowItWorks howItWorks={createHowItWorks()} />,
    );
    expect(getByTestId(CAMPAIGN_HOW_IT_WORKS_TEST_IDS.TITLE)).toHaveTextContent(
      'How it works',
    );
  });

  it('renders a step title and description', () => {
    const { getByTestId } = render(
      <CampaignHowItWorks howItWorks={createHowItWorks()} />,
    );
    expect(
      getByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_TITLE}-0`),
    ).toHaveTextContent('Step 1');
    expect(
      getByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_DESCRIPTION}-0`),
    ).toHaveTextContent('Do step 1');
  });

  it('does not render description when it is null', () => {
    const howItWorks = createHowItWorks({
      steps: [{ iconName: 'star', title: 'Step 1', description: null }],
    });
    const { queryByTestId } = render(
      <CampaignHowItWorks howItWorks={howItWorks} />,
    );
    expect(
      queryByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_DESCRIPTION}-0`),
    ).toBeNull();
  });

  it('renders multiple steps', () => {
    const howItWorks = createHowItWorks({
      steps: [
        {
          iconName: 'star',
          title: 'Step A',
          description: makeRichText('Desc A'),
        },
        {
          iconName: 'circle',
          title: 'Step B',
          description: makeRichText('Desc B'),
        },
      ],
    });
    const { getByTestId } = render(
      <CampaignHowItWorks howItWorks={howItWorks} />,
    );
    expect(
      getByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_TITLE}-0`),
    ).toHaveTextContent('Step A');
    expect(
      getByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_TITLE}-1`),
    ).toHaveTextContent('Step B');
  });

  it('draws a divider under every step but the last when showStepDividers is set', () => {
    const howItWorks = createHowItWorks({
      steps: [
        {
          iconName: 'star',
          title: 'Step A',
          description: makeRichText('Desc A'),
        },
        {
          iconName: 'circle',
          title: 'Step B',
          description: makeRichText('Desc B'),
        },
      ],
    });
    const { UNSAFE_getAllByProps } = render(
      <CampaignHowItWorks howItWorks={howItWorks} showStepDividers />,
    );

    const [first] = UNSAFE_getAllByProps({
      testID: `${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP}-0`,
    });
    const [last] = UNSAFE_getAllByProps({
      testID: `${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP}-1`,
    });
    expect(first.props.className).toContain('py-4');
    expect(first.props.className).toContain('border-b border-border-muted');
    expect(last.props.className).toContain('py-4');
    expect(last.props.className).not.toContain('border-b');
  });

  it('renders gracefully with no steps', () => {
    const howItWorks = createHowItWorks({ steps: [] });
    const { getByTestId, queryByTestId } = render(
      <CampaignHowItWorks howItWorks={howItWorks} />,
    );
    expect(getByTestId(CAMPAIGN_HOW_IT_WORKS_TEST_IDS.CONTAINER)).toBeDefined();
    expect(
      queryByTestId(`${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP}-0`),
    ).toBeNull();
  });

  it('renders circled step index for each step', () => {
    const { getByTestId } = render(
      <CampaignHowItWorks howItWorks={createHowItWorks()} />,
    );
    const stepIndex = getByTestId(
      `${CAMPAIGN_HOW_IT_WORKS_TEST_IDS.STEP_INDEX}-0`,
    );
    expect(stepIndex).toBeDefined();
    expect(stepIndex).toHaveTextContent('1');
  });
});
