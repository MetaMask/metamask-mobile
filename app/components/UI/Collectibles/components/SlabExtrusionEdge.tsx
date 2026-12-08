import React from 'react';
import { StyleSheet } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { View } from '../../primitives/View';
import {
  slabEdgeGradientColors,
  slabEdgeGradientLocations,
} from '../constants/collectiblesSlab.constants';

interface SlabExtrusionEdgeProps {
  thickness: number;
  length: number;
  phiDeg: number;
  dist: number;
  cx: number;
  cy: number;
}

const styles = StyleSheet.create({
  edge: {
    position: 'absolute',
    left: '50%',
    top: '50%',
  },
});

export function SlabExtrusionEdge({
  thickness,
  length,
  phiDeg,
  dist,
  cx,
  cy,
}: SlabExtrusionEdgeProps) {
  return (
    <View
      style={[
        styles.edge,
        {
          width: thickness,
          height: length,
          marginLeft: -thickness / 2,
          marginTop: -length / 2,
          transform: [
            { translateX: cx },
            { translateY: cy },
            { rotateZ: `${phiDeg}deg` },
            { rotateY: '90deg' },
            { translateZ: dist },
          ],
        },
      ]}
    >
      <LinearGradient
        colors={[...slabEdgeGradientColors]}
        locations={[...slabEdgeGradientLocations]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ width: thickness, height: length }}
      />
    </View>
  );
}
