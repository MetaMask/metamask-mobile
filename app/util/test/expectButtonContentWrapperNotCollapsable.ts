import { screen, within } from '@testing-library/react-native';

type TestElement = ReturnType<typeof screen.getByTestId>;

/**
 * Asserts that the content wrapper of a design-system `Button` is rendered
 * with `collapsable={false}`, i.e. the button was given
 * `contentWrapperProps={{ collapsable: false }}`.
 *
 * The wrapper is found by walking up from the button label to the nearest host
 * `View`. Do not assert on the button root or on any descendant instead:
 * `Pressable` hardcodes `collapsable={false}` on the root that carries the
 * testID, and the loading spinner adds more matching nodes, so those checks
 * pass even when the prop is missing.
 *
 * @param button - The button host element (for example from `getByTestId`).
 * @param label - The visible button label text.
 */
export const expectButtonContentWrapperNotCollapsable = (
  button: TestElement,
  label: string,
): void => {
  let wrapper: TestElement | null = within(button).getByText(label).parent;
  while (wrapper && String(wrapper.type) !== 'View') {
    wrapper = wrapper.parent;
  }

  expect(wrapper?.props.collapsable).toBe(false);
};
