import {
  SLAB_CORNER_FACET_LENGTH_EXTRA_PT,
  SLAB_CORNER_RADIUS_TO_WIDTH_RATIO,
  SLAB_HEIGHT_TO_WIDTH_RATIO,
  SLAB_MAX_HEIGHT,
  SLAB_MAX_WIDTH_TO_VIEWPORT,
  SLAB_MIN_HEIGHT,
  SLAB_THICKNESS_TO_WIDTH_RATIO,
  SLAB_VIEWPORT_HEIGHT_RATIO,
} from '../constants/collectiblesSlab.constants';

export function getSlabThickness(slabWidth: number) {
  return Math.round(SLAB_THICKNESS_TO_WIDTH_RATIO * slabWidth);
}

export function getSlabCornerRadius(slabWidth: number) {
  return SLAB_CORNER_RADIUS_TO_WIDTH_RATIO * slabWidth;
}

export function getSlabLayoutFromViewport(
  viewportWidth: number,
  viewportHeight: number,
) {
  const slabHeight = Math.min(
    SLAB_MAX_HEIGHT,
    Math.max(SLAB_MIN_HEIGHT, viewportHeight * SLAB_VIEWPORT_HEIGHT_RATIO),
    viewportWidth * SLAB_MAX_WIDTH_TO_VIEWPORT,
  );
  const slabWidth = slabHeight / SLAB_HEIGHT_TO_WIDTH_RATIO;
  return { slabWidth, slabHeight };
}

interface SlabEdgeSpec {
  key: string;
  length: number;
  phiDeg: number;
  dist: number;
  cx: number;
  cy: number;
}

export function getSlabEdgeSpecs(
  slabWidth: number,
  slabHeight: number,
  cornerRadius: number,
): SlabEdgeSpec[] {
  const halfW = slabWidth / 2;
  const halfH = slabHeight / 2;
  const straightLengthH = slabHeight - 2 * cornerRadius;
  const straightLengthW = slabWidth - 2 * cornerRadius;
  const facetLength = 0.765 * cornerRadius + SLAB_CORNER_FACET_LENGTH_EXTRA_PT;
  const facetDist = 0.924 * cornerRadius;

  const straight: SlabEdgeSpec[] = [
    {
      key: 'right',
      phiDeg: 0,
      length: straightLengthH,
      dist: halfW,
      cx: 0,
      cy: 0,
    },
    {
      key: 'bottom',
      phiDeg: 90,
      length: straightLengthW,
      dist: halfH,
      cx: 0,
      cy: 0,
    },
    {
      key: 'left',
      phiDeg: 180,
      length: straightLengthH,
      dist: halfW,
      cx: 0,
      cy: 0,
    },
    {
      key: 'top',
      phiDeg: 270,
      length: straightLengthW,
      dist: halfH,
      cx: 0,
      cy: 0,
    },
  ];

  const corners: { key: string; phiDeg: number; cx: number; cy: number }[] = [
    {
      key: 'br-a',
      phiDeg: 22.5,
      cx: halfW - cornerRadius,
      cy: halfH - cornerRadius,
    },
    {
      key: 'br-b',
      phiDeg: 67.5,
      cx: halfW - cornerRadius,
      cy: halfH - cornerRadius,
    },
    {
      key: 'bl-a',
      phiDeg: 112.5,
      cx: -halfW + cornerRadius,
      cy: halfH - cornerRadius,
    },
    {
      key: 'bl-b',
      phiDeg: 157.5,
      cx: -halfW + cornerRadius,
      cy: halfH - cornerRadius,
    },
    {
      key: 'tl-a',
      phiDeg: 202.5,
      cx: -halfW + cornerRadius,
      cy: -halfH + cornerRadius,
    },
    {
      key: 'tl-b',
      phiDeg: 247.5,
      cx: -halfW + cornerRadius,
      cy: -halfH + cornerRadius,
    },
    {
      key: 'tr-a',
      phiDeg: 292.5,
      cx: halfW - cornerRadius,
      cy: -halfH + cornerRadius,
    },
    {
      key: 'tr-b',
      phiDeg: 337.5,
      cx: halfW - cornerRadius,
      cy: -halfH + cornerRadius,
    },
  ];

  return [
    ...straight,
    ...corners.map(({ key, phiDeg, cx, cy }) => ({
      key,
      phiDeg,
      length: facetLength,
      dist: facetDist,
      cx,
      cy,
    })),
  ];
}
