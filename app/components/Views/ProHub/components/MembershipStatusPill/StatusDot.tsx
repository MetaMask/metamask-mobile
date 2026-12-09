import React from 'react';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

interface StatusDotProps {
  /** Dot and glow color. */
  color: string;
  testID?: string;
}

const SIZE = 12;

/**
 * 12px status dot with a soft glow, as drawn in the Pro Hub design.
 * Geometry matches the Figma "Group 2147255943" asset.
 */
const StatusDot = ({ color, testID }: StatusDotProps) => (
  <Svg
    width={SIZE}
    height={SIZE}
    viewBox="0 0 12 12"
    fill="none"
    testID={testID}
  >
    <Defs>
      <RadialGradient
        id="statusDotGlow"
        cx="0"
        cy="0"
        r="1"
        gradientUnits="userSpaceOnUse"
        gradientTransform="translate(6 6) rotate(90) scale(6)"
      >
        <Stop offset="0.346154" stopColor={color} stopOpacity="0" />
        <Stop offset="1" stopColor={color} />
      </RadialGradient>
    </Defs>
    <Circle cx="6" cy="6" r="6" opacity="0.4" fill="url(#statusDotGlow)" />
    <Circle cx="6.03042" cy="6.03076" r="2.83846" fill={color} stroke="black" />
  </Svg>
);

export default StatusDot;
