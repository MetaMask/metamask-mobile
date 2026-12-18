import { BoldElement, JSXElement } from '@metamask/snaps-sdk/jsx';
import { getJsxChildren } from '@metamask/snaps-utils';
import { NonEmptyArray } from '@metamask/type-utils';
import { FontWeight, TextVariant } from '@metamask/design-system-react-native';
import { mapTextToTemplate } from '../utils';
import { UIComponentFactory } from './types';

export const bold: UIComponentFactory<BoldElement> = ({
  element: e,
  ...params
}) => ({
  element: 'Text',
  children: mapTextToTemplate(
    getJsxChildren(e) as NonEmptyArray<string | JSXElement>,
    { ...params, textFontWeight: FontWeight.Bold },
  ),
  props: {
    variant: TextVariant.BodyMd,
    fontWeight: FontWeight.Bold,
    color: params.textColor,
    numberOfLines: 0,
    flexWrap: 'wrap',
  },
});
