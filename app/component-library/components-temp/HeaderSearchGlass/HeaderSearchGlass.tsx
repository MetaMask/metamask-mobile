import React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import {
  Box,
  Button,
  ButtonIconSize,
  ButtonVariant,
  HeaderSearch,
  HeaderSearchVariant,
  IconName,
  TextFieldSearch,
  type HeaderSearchInlineProps,
  type HeaderSearchProps,
  type HeaderSearchScreenProps,
} from '@metamask/design-system-react-native';

import { strings } from '../../../../locales/i18n';
import ButtonIconGlass from '../ButtonIconGlass';
import CapsuleGlass from '../CapsuleGlass';
import HeaderGlass, { type HeaderGlassOptions } from '../HeaderGlass';

export type HeaderSearchGlassProps = HeaderSearchProps &
  HeaderGlassOptions & {
    /** The content's scroll offset; fades the `animated` backdrop in. */
    scrollY?: SharedValue<number>;
  };

const BASE_CLASS = 'h-14 flex-row items-center';

const withClass = (base: string, ...classNames: (string | undefined)[]) =>
  [base, ...classNames].filter(Boolean).join(' ');

const SearchFieldGlass = ({
  textFieldSearchProps,
}: Pick<HeaderSearchProps, 'textFieldSearchProps'>) => (
  <Box className="flex-1">
    <CapsuleGlass className="h-12">
      <TextFieldSearch
        {...textFieldSearchProps}
        // RN 0.88's legacy type condition resolves physical textAlign values.
        // Remove this cast with RN 0.90 when the legacy condition is dropped.
        inputProps={
          textFieldSearchProps.inputProps as React.ComponentProps<
            typeof TextFieldSearch
          >['inputProps']
        }
        // The capsule draws the fill and the outline.
        className={withClass(
          'h-12 flex-1 border-0 bg-transparent',
          textFieldSearchProps.className,
        )}
      />
    </CapsuleGlass>
  </Box>
);

const ScreenRowGlass = ({
  variant: _variant,
  textFieldSearchProps,
  className,
  onPressBackButton,
  backButtonProps,
  ...boxProps
}: HeaderSearchScreenProps) => (
  <Box
    {...boxProps}
    className={withClass(`${BASE_CLASS} ml-1 mr-4 gap-2`, className)}
  >
    <ButtonIconGlass
      isCapsule
      size={ButtonIconSize.Md}
      {...backButtonProps}
      iconName={IconName.ArrowLeft}
      onPress={onPressBackButton}
    />
    <SearchFieldGlass textFieldSearchProps={textFieldSearchProps} />
  </Box>
);

const InlineRowGlass = ({
  variant: _variant,
  textFieldSearchProps,
  className,
  onPressCancelButton,
  cancelButtonProps,
  ...boxProps
}: HeaderSearchInlineProps) => (
  <Box
    {...boxProps}
    className={withClass(`${BASE_CLASS} mx-4 gap-2`, className)}
  >
    <SearchFieldGlass textFieldSearchProps={textFieldSearchProps} />
    <CapsuleGlass className="h-12">
      <Button
        {...cancelButtonProps}
        variant={ButtonVariant.Tertiary}
        onPress={onPressCancelButton}
        textProps={{
          ...cancelButtonProps?.textProps,
          className: withClass(
            'text-default',
            cancelButtonProps?.textProps?.className,
          ),
        }}
      >
        {strings('browser.cancel')}
      </Button>
    </CapsuleGlass>
  </Box>
);

/**
 * MMDS `HeaderSearch` with its search field, back and cancel buttons in glass
 * capsules. MMDS exposes no slots, so the glass row rebuilds its layout.
 * Pass `isFloating={false}` to keep the header in flow, as `HeaderSearch` is.
 */
const HeaderSearchGlass = ({
  isGlass = true,
  backdrop,
  fadeInDistance,
  isFloating,
  scrollY,
  ...props
}: HeaderSearchGlassProps) => {
  if (!isGlass) {
    return <HeaderSearch {...props} />;
  }

  const { onLayout, ...rowProps } = props;

  return (
    <HeaderGlass
      onLayout={onLayout}
      backdrop={backdrop}
      scrollDistance={scrollY}
      fadeInDistance={fadeInDistance}
      isFloating={isFloating}
    >
      {rowProps.variant === HeaderSearchVariant.Screen ? (
        <ScreenRowGlass {...rowProps} />
      ) : (
        <InlineRowGlass {...rowProps} />
      )}
    </HeaderGlass>
  );
};

HeaderSearchGlass.displayName = 'HeaderSearchGlass';

export default HeaderSearchGlass;
