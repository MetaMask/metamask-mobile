import {
  PARALLAX_REST_VALUE,
  PARALLAX_SMOOTHING,
  PARALLAX_SMOOTHING_REFERENCE_HZ,
  PARALLAX_TILT_DEADZONE,
  parallaxSmoothingFactor,
  shapeCardTilt,
  shapeParallaxTilt,
  shapeVbaModuleTilt,
  smoothParallaxTilt,
  CARD_TILT_DEADZONE,
  VBA_MODULE_TILT_DEADZONE,
  PARALLAX_TILT_AMPLITUDE,
  pitchToParallaxValue,
  tiltToParallaxValue,
} from './parallax';

const HZ = PARALLAX_SMOOTHING_REFERENCE_HZ;

describe('tiltToParallaxValue', () => {
  it('maps a flat device to the resting (centred) value', () => {
    expect(tiltToParallaxValue(0)).toBe(PARALLAX_REST_VALUE);
  });

  it('maps full positive tilt to rest + amplitude', () => {
    expect(tiltToParallaxValue(1)).toBe(
      PARALLAX_REST_VALUE + PARALLAX_TILT_AMPLITUDE,
    );
  });

  it('maps full negative tilt to rest - amplitude', () => {
    expect(tiltToParallaxValue(-1)).toBe(
      PARALLAX_REST_VALUE - PARALLAX_TILT_AMPLITUDE,
    );
  });

  it('maps a partial tilt linearly around the resting value', () => {
    expect(tiltToParallaxValue(0.5)).toBe(75);
    expect(tiltToParallaxValue(-0.5)).toBe(25);
  });

  it('clamps values beyond the normalized range', () => {
    expect(tiltToParallaxValue(2)).toBe(
      PARALLAX_REST_VALUE + PARALLAX_TILT_AMPLITUDE,
    );
    expect(tiltToParallaxValue(-2)).toBe(
      PARALLAX_REST_VALUE - PARALLAX_TILT_AMPLITUDE,
    );
  });
});

describe('pitchToParallaxValue', () => {
  it('maps a device at its neutral pitch to the resting (centred) value', () => {
    expect(pitchToParallaxValue(0)).toBe(PARALLAX_REST_VALUE);
  });

  it('maps full positive pitch to rest - amplitude', () => {
    expect(pitchToParallaxValue(1)).toBe(
      PARALLAX_REST_VALUE - PARALLAX_TILT_AMPLITUDE,
    );
  });

  it('maps full negative pitch to rest + amplitude', () => {
    expect(pitchToParallaxValue(-1)).toBe(
      PARALLAX_REST_VALUE + PARALLAX_TILT_AMPLITUDE,
    );
  });

  it('maps a partial pitch to the opposite side of the resting value', () => {
    expect(pitchToParallaxValue(0.5)).toBe(25);
    expect(pitchToParallaxValue(-0.5)).toBe(75);
  });

  it('clamps values beyond the normalized range', () => {
    expect(pitchToParallaxValue(2)).toBe(
      PARALLAX_REST_VALUE - PARALLAX_TILT_AMPLITUDE,
    );
    expect(pitchToParallaxValue(-2)).toBe(
      PARALLAX_REST_VALUE + PARALLAX_TILT_AMPLITUDE,
    );
  });

  it.each([-2, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 2])(
    'inverts tiltToParallaxValue for a pitch of %s',
    (pitch) => {
      expect(pitchToParallaxValue(pitch)).toBe(tiltToParallaxValue(-pitch));
    },
  );
});

describe('shapeCardTilt', () => {
  it('holds the rest pose for a device that is still', () => {
    expect(shapeCardTilt(0)).toBe(0);
  });

  it('holds the rest pose for movement inside the deadzone', () => {
    // Squared, because the hook reports an already-curved tilt.
    const insideDeadzone = (CARD_TILT_DEADZONE / 2) ** 2;

    expect(shapeCardTilt(insideDeadzone)).toBe(0);
    expect(shapeCardTilt(-insideDeadzone)).toBe(0);
  });

  it('preserves full travel at the extremes', () => {
    expect(shapeCardTilt(1)).toBeCloseTo(1, 10);
    expect(shapeCardTilt(-1)).toBeCloseTo(-1, 10);
  });

  it('preserves the direction of the tilt', () => {
    expect(shapeCardTilt(-0.25)).toBeCloseTo(-shapeCardTilt(0.25), 10);
  });

  it('responds to a small deliberate tilt far more than the raw curve would', () => {
    // A third of the way through the travel, as reported by the hook.
    const smallTilt = (1 / 3) ** 2;

    expect(shapeCardTilt(smallTilt)).toBeGreaterThan(smallTilt * 2.5);
  });

  it('stays eased above a proportional response without over-boosting it', () => {
    // Halfway through the travel, as reported by the hook's squared curve.
    // Below the proportional response the card would need a deliberate turn
    // before it answered at all; far above it, the drift of a hand holding a
    // phone still enough to read drives the artboard.
    const halfway = 0.5 ** 2;
    const proportional = (0.5 - CARD_TILT_DEADZONE) / (1 - CARD_TILT_DEADZONE);

    expect(shapeCardTilt(halfway)).toBeGreaterThan(proportional);
    expect(shapeCardTilt(halfway)).toBeLessThan(proportional * 1.15);
  });

  it('damps the smallest movements hardest', () => {
    // Share of the travel reached per share of the travel turned through. A
    // gain change bites hardest near rest; an amplitude change would move
    // every one of these by the same factor.
    const responseAt = (fraction: number) =>
      shapeCardTilt(fraction ** 2) / fraction;

    expect(responseAt(0.1)).toBeLessThan(responseAt(0.25));
    expect(responseAt(0.25)).toBeLessThan(responseAt(0.5));
  });

  it('increases monotonically with the tilt', () => {
    const samples = [0.05, 0.15, 0.3, 0.5, 0.75, 1].map(shapeCardTilt);

    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThan(samples[i - 1]);
    }
  });
});

describe('shapeParallaxTilt', () => {
  it('holds the graphic at rest for a device that is still', () => {
    expect(shapeParallaxTilt(0)).toBe(0);
  });

  it('holds the graphic at rest for movement inside the deadzone', () => {
    // Squared, because the hook reports an already-curved tilt.
    const insideDeadzone = (PARALLAX_TILT_DEADZONE / 2) ** 2;

    expect(shapeParallaxTilt(insideDeadzone)).toBe(0);
    expect(shapeParallaxTilt(-insideDeadzone)).toBe(0);
  });

  it('preserves full travel at the extremes', () => {
    expect(shapeParallaxTilt(1)).toBeCloseTo(1, 10);
    expect(shapeParallaxTilt(-1)).toBeCloseTo(-1, 10);
  });

  it('preserves the direction of the tilt', () => {
    expect(shapeParallaxTilt(-0.25)).toBeCloseTo(-shapeParallaxTilt(0.25), 10);
  });

  it('increases monotonically with the tilt', () => {
    const samples = [0.05, 0.15, 0.3, 0.5, 0.75, 1].map(shapeParallaxTilt);

    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThan(samples[i - 1]);
    }
  });

  it('damps rather than boosts, unlike the card curve', () => {
    const midTilt = 0.5 ** 2;

    expect(shapeParallaxTilt(midTilt)).toBeLessThan(midTilt);
    expect(shapeParallaxTilt(midTilt)).toBeLessThan(shapeCardTilt(midTilt));
  });

  it('rejects a jitter the raw curve would still pass through', () => {
    // Roughly a degree of tremor, amplified by the roll correction.
    const tremor = (PARALLAX_TILT_DEADZONE * 0.9) ** 2;

    expect(tremor).toBeGreaterThan(0);
    expect(shapeParallaxTilt(tremor)).toBe(0);
  });

  it('keeps the reach of the raw curve above the noise floor', () => {
    // The handful of degrees a phone actually moves while its screen is being
    // read. Subtracting the deadzone before the exponent instead of after
    // shrinks these to almost nothing while still satisfying every assertion
    // above, which is how the reach was lost once already.
    const travelled = [0.25, 0.33, 0.5, 0.67];

    for (const fraction of travelled) {
      const raw = fraction ** 2;

      expect(shapeParallaxTilt(raw)).toBeGreaterThan(raw * 0.8);
    }
  });
});

describe('shapeVbaModuleTilt', () => {
  // What `useDeviceOrientation` reports for a roll of `degrees`: the angle
  // over its 30 degree travel, squared by its response curve.
  const reportedTilt = (degrees: number) => (degrees / 30) ** 2;

  it('holds a centred tilt at rest', () => {
    expect(shapeVbaModuleTilt(0)).toBe(0);
  });

  it('holds a tilt inside the deadzone at rest', () => {
    expect(shapeVbaModuleTilt((VBA_MODULE_TILT_DEADZONE / 2) ** 2)).toBe(0);
  });

  it('moves at least three times as far as the parallax graphic at 10 degrees', () => {
    const tilt = reportedTilt(10);

    expect(shapeVbaModuleTilt(tilt)).toBeGreaterThan(
      shapeParallaxTilt(tilt) * 3,
    );
  });

  it('reaches full travel at full tilt', () => {
    expect(shapeVbaModuleTilt(1)).toBeCloseTo(1);
    expect(shapeVbaModuleTilt(-1)).toBeCloseTo(-1);
  });

  it('preserves the direction of a negative tilt', () => {
    expect(shapeVbaModuleTilt(-reportedTilt(15))).toBeLessThan(0);
  });

  it('increases monotonically so the response never reverses', () => {
    const shaped = [5, 10, 15, 20, 25, 30].map((degrees) =>
      shapeVbaModuleTilt(reportedTilt(degrees)),
    );

    shaped.slice(1).forEach((value, index) => {
      expect(value).toBeGreaterThan(shaped[index]);
    });
  });
});

describe('parallaxSmoothingFactor', () => {
  it('uses the authored weight at the reference sample rate', () => {
    expect(parallaxSmoothingFactor(HZ)).toBeCloseTo(PARALLAX_SMOOTHING, 10);
  });

  it('weights each sample more heavily when they arrive less often', () => {
    expect(parallaxSmoothingFactor(HZ / 2)).toBeGreaterThan(PARALLAX_SMOOTHING);
  });

  it('settles in the same wall-clock time at half the sample rate', () => {
    const ease = (hz: number, samples: number): number => {
      let value = 0;
      for (let i = 0; i < samples; i++)
        value = smoothParallaxTilt(value, 1, hz);
      return value;
    };

    expect(ease(HZ / 2, 10)).toBeCloseTo(ease(HZ, 20), 10);
  });

  it('never weights a sample beyond the reading itself', () => {
    expect(parallaxSmoothingFactor(1)).toBeLessThanOrEqual(1);
  });

  it('falls back to the authored weight for a rate it cannot use', () => {
    expect(parallaxSmoothingFactor(0)).toBe(PARALLAX_SMOOTHING);
    expect(parallaxSmoothingFactor(-1)).toBe(PARALLAX_SMOOTHING);
    expect(parallaxSmoothingFactor(NaN)).toBe(PARALLAX_SMOOTHING);
  });
});

describe('smoothParallaxTilt', () => {
  it('stays put when the reading has not changed', () => {
    expect(smoothParallaxTilt(0.4, 0.4, HZ)).toBeCloseTo(0.4, 10);
  });

  it('moves only part of the way towards a new reading', () => {
    expect(smoothParallaxTilt(0, 1, HZ)).toBeCloseTo(PARALLAX_SMOOTHING, 10);
  });

  it('never lets a single-sample spike through at full amplitude', () => {
    expect(smoothParallaxTilt(0, 1, HZ)).toBeLessThan(0.5);
  });

  it('decays a single-sample spike back towards rest', () => {
    let value = smoothParallaxTilt(0, 1, HZ);
    for (let i = 0; i < 10; i++) {
      value = smoothParallaxTilt(value, 0, HZ);
    }

    expect(Math.abs(value)).toBeLessThan(0.05);
  });

  it('converges on a sustained reading', () => {
    let value = 0;
    for (let i = 0; i < 60; i++) {
      value = smoothParallaxTilt(value, 1, HZ);
    }

    expect(value).toBeCloseTo(1, 3);
  });

  it('eases symmetrically in both directions', () => {
    expect(smoothParallaxTilt(0, -1, HZ)).toBeCloseTo(
      -smoothParallaxTilt(0, 1, HZ),
      10,
    );
  });
});
