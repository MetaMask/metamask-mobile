import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * TMCU-1969 prototype: Phosphor "arrows-down-up" (regular, MIT) for the Trade
 * tab, which the MetaMask icon set doesn't include.
 */
const ArrowsDownUpIcon = ({
  color,
  size,
}: {
  color: string;
  size: number;
}): React.JSX.Element => (
  <Svg width={size} height={size} viewBox="0 0 256 256">
    <Path
      fill={color}
      d="M117.66,170.34a8,8,0,0,1,0,11.32l-32,32a8,8,0,0,1-11.32,0l-32-32a8,8,0,0,1,11.32-11.32L72,188.69V48a8,8,0,0,1,16,0V188.69l18.34-18.35A8,8,0,0,1,117.66,170.34Zm96-96-32-32a8,8,0,0,0-11.32,0l-32,32a8,8,0,0,0,11.32,11.32L168,67.31V208a8,8,0,0,0,16,0V67.31l18.34,18.35a8,8,0,0,0,11.32-11.32Z"
    />
  </Svg>
);

export default ArrowsDownUpIcon;
