import { LinkElement, JSXElement } from '@metamask/snaps-sdk/jsx';
import { getJsxChildren } from '@metamask/snaps-utils';
import { NonEmptyArray } from '@metamask/type-utils';
import { TextColor } from '@metamask/design-system-react-native';
import { mapTextToTemplate } from '../utils';
import { UIComponentFactory } from './types';

export const link: UIComponentFactory<LinkElement> = ({
  element: e,
  ...params
}) => {
  const processedChildren = getJsxChildren(e).map((child) => {
    if (typeof child === 'string') {
      return child;
    }

    if (child?.type === 'Icon') {
      return {
        ...child,
        props: {
          ...child.props,
          color: 'primary',
        },
      };
    }

    return child;
  });

  return {
    element: 'SnapUILink',
    children: mapTextToTemplate(
      processedChildren as NonEmptyArray<string | JSXElement>,
      { ...params, textColor: TextColor.PrimaryDefault },
    ),
    props: {
      href: e.props.href,
      isInline: params.textVariant !== undefined,
    },
  };
};
