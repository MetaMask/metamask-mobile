import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { strings } from '../../../../../../locales/i18n';
import CashbackPanel, {
  type CashbackPanelProps,
  type CashbackPanelStatus,
} from './CashbackPanel';
import { CashbackPanelSelectors } from './CashbackPanel.testIds';

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated/mock');
  return { ...actual, useReducedMotion: jest.fn(() => false) };
});

const renderPanel = (overrides: Partial<CashbackPanelProps> = {}) => {
  const props: CashbackPanelProps = {
    status: 'accruing',
    amountLabel: '$0.00',
    hasBalance: false,
    onClaim: jest.fn(),
    onSetup: jest.fn(),
    ...overrides,
  };
  return { ...render(<CashbackPanel {...props} />), props };
};

describe('CashbackPanel', () => {
  it.each<[CashbackPanelStatus, string]>([
    ['accruing', strings('card.card_home.cashback_panel.zero')],
    ['claimable', strings('card.card_home.cashback_panel.ready')],
    ['unclaimable', strings('card.card_home.cashback_panel.ready')],
    [
      'notYetClaimable',
      strings('card.card_home.cashback_panel.not_yet_claimable'),
    ],
    ['belowMinimum', 'Keep spending to claim'],
    ['claiming', strings('card.card_home.cashback_panel.claiming')],
    [
      'setupMoneyAccount',
      strings('card.card_home.cashback_panel.setup_money_account'),
    ],
    ['setupFunding', strings('card.card_home.cashback_panel.setup_funding')],
    ['unavailable', strings('card.card_home.cashback_panel.unavailable')],
  ])('shows the %s sublabel', (status, expected) => {
    const { getByTestId } = renderPanel({ status });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      expected,
    );
  });

  it('shows the same sublabel on every network when claimable (no destination or fee)', () => {
    const { getByTestId } = renderPanel({ status: 'claimable' });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      'Your cashback is ready',
    );
  });

  it.each<[string, Partial<CashbackPanelProps>, string]>([
    ['zero balance', {}, 'Spend to start earning'],
    [
      'claimable',
      { status: 'claimable', amountLabel: '$2.30', hasBalance: true },
      'Your cashback is ready',
    ],
    [
      'claiming',
      { status: 'claiming', amountLabel: '$2.30', hasBalance: true },
      'On its way…',
    ],
  ])(
    'uses the %s copy without repeating the amount',
    (_name, overrides, expected) => {
      const { getByTestId } = renderPanel(overrides);
      const sublabel = getByTestId(CashbackPanelSelectors.SUBLABEL);

      expect(sublabel).toHaveTextContent(expected);
      expect(sublabel).not.toHaveTextContent(/\$\d+\.\d{2}/);
    },
  );

  it('claims the full balance from the pill', () => {
    const { getByTestId, props } = renderPanel({
      status: 'claimable',
      amountLabel: '$12.30',
      hasBalance: true,
    });

    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$12.30');
    fireEvent.press(pill);

    expect(props.onClaim).toHaveBeenCalledTimes(1);
  });

  it('opens setup from the pill when a destination is missing', () => {
    const { getByTestId, props } = renderPanel({
      status: 'setupMoneyAccount',
    });

    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

    expect(props.onSetup).toHaveBeenCalledTimes(1);
    expect(props.onClaim).not.toHaveBeenCalled();
  });

  it('shows an informational pill while accruing', () => {
    const { getByTestId, props } = renderPanel({ status: 'accruing' });

    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$0.00');
    fireEvent.press(pill);

    expect(props.onClaim).not.toHaveBeenCalled();
  });

  it('shimmers the claim pill only while claimable', async () => {
    const claimable = renderPanel({ status: 'claimable', hasBalance: true });
    expect(
      await claimable.findByTestId(CashbackPanelSelectors.PILL_SHIMMER),
    ).toBeOnTheScreen();
    claimable.unmount();

    const claiming = renderPanel({ status: 'claiming', hasBalance: true });
    expect(
      claiming.queryByTestId(CashbackPanelSelectors.PILL_SHIMMER),
    ).toBeNull();
  });

  it('keeps the claim pill still with Reduce Motion on', () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    const { getByTestId, queryByTestId } = renderPanel({
      status: 'claimable',
      hasBalance: true,
    });

    expect(getByTestId(CashbackPanelSelectors.PILL)).toBeOnTheScreen();
    expect(queryByTestId(CashbackPanelSelectors.PILL_SHIMMER)).toBeNull();
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });

  it('shows skeletons while loading', () => {
    const { getByTestId, queryByTestId } = renderPanel({ status: 'loading' });

    expect(getByTestId(CashbackPanelSelectors.SKELETON)).toBeOnTheScreen();
    expect(queryByTestId(CashbackPanelSelectors.PILL)).toBeNull();
  });

  it.each<CashbackPanelStatus>(['accruing', 'claimable', 'claiming'])(
    'shows no progress bar when %s',
    (status) => {
      const { queryByRole } = renderPanel({ status, hasBalance: true });

      expect(queryByRole('progressbar')).toBeNull();
    },
  );

  it('shows the cashback rate in the title when known', () => {
    const { getByTestId } = renderPanel({ percentageLabel: '3' });

    expect(getByTestId(CashbackPanelSelectors.TITLE)).toHaveTextContent(
      '3% cashback',
    );
  });

  it('falls back to a plain title without a rate', () => {
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.TITLE)).toHaveTextContent(
      'Cashback',
    );
  });

  it('shows only the spend prompt for a first-time user', () => {
    const { getByTestId } = renderPanel();

    const sublabel = getByTestId(CashbackPanelSelectors.SUBLABEL);
    expect(sublabel).toHaveTextContent('Spend to start earning');
    expect(sublabel).not.toHaveTextContent(/lifetime/);
  });

  it('leads with lifetime cashback for a returning user with nothing to claim', () => {
    const { getByTestId } = renderPanel({
      lifetimeEarnedLabel: '$10.00',
    });

    const sublabel = getByTestId(CashbackPanelSelectors.SUBLABEL);
    expect(sublabel).toHaveTextContent('$10.00 lifetime');
    expect(sublabel.props.accessibilityLabel).toContain(
      'Spend to start earning',
    );
  });

  it('keeps the pill claimable-looking when the balance cannot be claimed right now', async () => {
    const { getByTestId, findByTestId, props } = renderPanel({
      status: 'unclaimable',
      amountLabel: '$10.00',
      hasBalance: true,
    });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      'Your cashback is ready',
    );
    expect(
      await findByTestId(CashbackPanelSelectors.PILL_SHIMMER),
    ).toBeOnTheScreen();
    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$10.00');
    fireEvent.press(pill);
    expect(props.onClaim).toHaveBeenCalledTimes(1);
  });

  it('greys the pill and asks to keep spending when the balance is below the fee', () => {
    const { getByTestId, queryByTestId, props } = renderPanel({
      status: 'belowMinimum',
      amountLabel: '$0.04',
      hasBalance: true,
    });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      'Keep spending to claim',
    );
    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$0.04');
    fireEvent.press(pill);
    expect(props.onClaim).not.toHaveBeenCalled();
    expect(queryByTestId(CashbackPanelSelectors.PILL_SHIMMER)).toBeNull();
  });

  it('shows money that is not ready to claim yet, and lets a tap explain why', () => {
    const { getByTestId, queryByTestId, props } = renderPanel({
      status: 'notYetClaimable',
      amountLabel: '$4.65',
      hasBalance: true,
    });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      'Not ready to claim yet',
    );
    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$4.65');
    fireEvent.press(pill);
    expect(props.onClaim).toHaveBeenCalledTimes(1);
    expect(queryByTestId(CashbackPanelSelectors.PILL_SHIMMER)).toBeNull();
  });

  it('greys the pill with just the amount when a balance is not claimable yet', () => {
    const { getByTestId, queryByTestId, props } = renderPanel({
      status: 'accruing',
      amountLabel: '$3.40',
      hasBalance: true,
    });

    const pill = getByTestId(CashbackPanelSelectors.PILL);
    expect(pill).toHaveTextContent('$3.40');
    fireEvent.press(pill);
    expect(props.onClaim).not.toHaveBeenCalled();
    expect(queryByTestId(CashbackPanelSelectors.PILL_SHIMMER)).toBeNull();
  });
});
