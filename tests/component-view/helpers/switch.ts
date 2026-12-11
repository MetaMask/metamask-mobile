interface SwitchHostElement {
  props: { value?: boolean; on?: boolean };
}

/** iOS exposes `value`; Android exposes `on`. */
export const getSwitchValue = (switchElement: SwitchHostElement): boolean => {
  if (typeof switchElement.props.on === 'boolean') {
    return switchElement.props.on;
  }
  return switchElement.props.value === true;
};
