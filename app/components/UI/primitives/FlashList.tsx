import React, { type Ref } from 'react';
import {
  FlashList as ShopifyFlashList,
  type FlashListProps,
  type FlashListRef,
} from '@shopify/flash-list';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

export type { ListRenderItem } from '@shopify/flash-list';

interface Props<T> extends FlashListProps<T> {
  className?: string;
  contentContainerClassName?: string;
  ref?: Ref<FlashListRef<T>>;
}

export function FlashList<T>({
  className,
  contentContainerClassName,
  style,
  contentContainerStyle,
  ref,
  ...rest
}: Props<T>) {
  const tw = useTailwind();

  return (
    <ShopifyFlashList
      ref={ref}
      {...rest}
      style={className ? [tw.style(className), style] : style}
      contentContainerStyle={
        contentContainerClassName
          ? [tw.style(contentContainerClassName), contentContainerStyle]
          : contentContainerStyle
      }
    />
  );
}
