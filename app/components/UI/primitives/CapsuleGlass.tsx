import React from 'react';
import DSCapsuleGlass, {
  type CapsuleGlassProps,
} from '../../../component-library/components-temp/CapsuleGlass/CapsuleGlass';

interface Props extends CapsuleGlassProps {
  className?: string;
}

/**
 * @deprecated Please update your code to use `CapsuleGlass` from `app/component-library/components-temp/CapsuleGlass/CapsuleGlass` directly, which now supports `className`.
 */
export function CapsuleGlass({ className, ...rest }: Props) {
  return <DSCapsuleGlass {...rest} className={className} />;
}
