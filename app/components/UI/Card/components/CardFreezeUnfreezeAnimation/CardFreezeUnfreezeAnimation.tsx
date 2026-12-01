import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import {
  Alignment,
  Fit,
  RiveErrorType,
  RiveView,
  useRive,
  useRiveBoolean,
  useRiveFile,
  useRiveTrigger,
  useViewModelInstance,
  type RiveError,
  type RiveViewRef,
} from '@rive-app/react-native';
import Logger from '../../../../../util/Logger';
import { useReduceMotionState } from '../../../Money/hooks/useReduceMotion';
import cardFreezeUnfreezeRiv from '../../../../../animations/card_freeze_unfreeze.riv';
import cardArtFallback from '../../../../../images/mm_card_regular.png';
import cardFrontFullRes from '../../../../../images/card_freeze_card_front.png';

/** Runtime-facing names; MUST match the names authored in the .riv file. */
const ARTBOARD_NAME = 'Card Freeze/Unfreeze';
const STATE_MACHINE_NAME = 'CardStateMachine';
const VIEW_MODEL_NAME = 'Card';
const FREEZE_TRIGGER_PATH = 'freeze';
const UNFREEZE_TRIGGER_PATH = 'unfreeze';
/** The file's default instance sets this to true, so it is always set from the card. */
const FROZEN_PATH = 'frozen';

/** Out-of-band asset the .riv file references for the card face art. */
const CARD_FRONT_ASSET_NAME = 'DigitalCard-NewBrand';

/**
 * The artboard's native dimensions in the .riv file (the file itself is
 * never modified). The RiveView is scaled so the artboard's 851-wide card
 * face spans the static card's width (Fit.Contain) — see the layout below.
 */
const ARTBOARD_WIDTH = 981;
const ARTBOARD_HEIGHT = 1209;
/** The card's size and top-left position inside the artboard. */
const CARD_IN_ARTBOARD_WIDTH = 851;
const CARD_IN_ARTBOARD_HEIGHT = 540;
const CARD_IN_ARTBOARD_X = 65;
const CARD_IN_ARTBOARD_Y = 334;
const STATIC_ART_FADE_MS = 150;

const styles = StyleSheet.create({
  hidden: {
    opacity: 0,
  },
  absolute: {
    position: 'absolute',
  },
  topLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  overflowVisible: {
    overflow: 'visible',
  },
  /** Centres a child within the parent's bounds. */
  centre: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  frozenFallback: {
    opacity: 0.5,
  },
  /** Blocks all touches so the tiles below stay tappable. */
  noPointer: {
    pointerEvents: 'none',
  },
});

// Stable across renders: Nitro installs the asset loader when the file loads,
// so a new options object would reload the ~1.8 MB file.
const RIVE_FILE_OPTIONS = {
  referencedAssets: {
    [CARD_FRONT_ASSET_NAME]: { source: cardFrontFullRes as number },
  },
};

export interface CardFreezeUnfreezeAnimationProps {
  /** Whether the card is currently frozen (drives which trigger fires). */
  isFrozen: boolean;
  /** Static art shown while the Rive view loads, on error, or under Reduce Motion. */
  fallbackSource: ImageSourcePropType;
  /** The static card's rendered width (the fallback matches this size). */
  width: number;
  testID?: string;
}

/**
 * Rive freeze/unfreeze animation for the Card home card art. Plays the
 * `freeze` trigger when the card is frozen and `unfreeze` when it is
 * unfrozen, via the "Card" view model's trigger properties.
 *
 * The RiveView scales the whole artboard (981×1209, the .riv file is
 * untouched) so its 851-wide card face spans the card art's width — the
 * view is rendered at width × 981/851 with Fit.Contain, offset so the
 * artboard's card lands on the card art's position. `pointerEvents="none"` on the overlay lets touches
 * pass through to the tiles below.
 *
 * The static card art fades in once loaded and stays visible until the Rive
 * view is ready; it is the only thing rendered when Reduce Motion is on or
 * Rive fails. A card that is already frozen opens in the file's frozen pose
 * (no replay); the freeze plays only when the card is frozen during the visit.
 *
 * The card face (`cardFront` on the view model) is supplied out-of-band via
 * the referenced-assets mechanism — the .riv file's embedded copy is empty.
 *
 * The trigger fires lazily: the desired state is queued until the view model
 * instance and its trigger property are both available, so a freeze that
 * happens at mount is not dropped by the async view model load.
 */
const CardFreezeUnfreezeAnimation = ({
  isFrozen,
  fallbackSource,
  width,
  testID,
}: CardFreezeUnfreezeAnimationProps) => {
  // Unresolved (null) counts as "animate" for the static source, so the
  // full-resolution card loads once at mount instead of after a swap.
  const reduceMotionState = useReduceMotionState();
  const [hasRiveError, setHasRiveError] = useState(false);
  const wasFrozenAtMountRef = useRef(isFrozen);
  const hasEverFiredRef = useRef(false);
  const { riveFile } = useRiveFile(cardFreezeUnfreezeRiv, RIVE_FILE_OPTIONS);
  const { riveViewRef, setHybridRef } = useRive();
  const isFrozenRef = useRef(isFrozen);
  isFrozenRef.current = isFrozen;
  const { instance: viewModelInstance } = useViewModelInstance(riveFile, {
    async: true,
    viewModelName: VIEW_MODEL_NAME,
    onInit: (instance) =>
      instance.booleanProperty(FROZEN_PATH)?.set(isFrozenRef.current),
  });

  const useStaticFallback = reduceMotionState === true || hasRiveError;
  const animate = reduceMotionState === false && !hasRiveError;
  const isRiveReady = animate && Boolean(riveFile) && Boolean(riveViewRef);

  const handleError = useCallback((riveError: RiveError) => {
    Logger.error(new Error(riveError.message), {
      tags: { feature: 'card-home' },
      context: {
        name: 'CardFreezeUnfreezeAnimation',
        data: {
          artboardName: ARTBOARD_NAME,
          errorType: RiveErrorType[riveError.type],
        },
      },
    });
    setHasRiveError(true);
  }, []);

  // -- Trigger firing -------------------------------------------------------
  // The desired state (freeze vs unfreeze) is queued in a ref. The trigger
  // fires when the view model instance AND its trigger property are both
  // available — not at mount, which races the async view model load.

  const hasFiredRef = useRef(false);
  // Native Rive draws before its frame is applied (at the artboard's own
  // size, and hiding the view does not stop it), so the view only mounts
  // once the card has been frozen. An unfrozen card opens on the static art.
  const [needsRive, setNeedsRive] = useState(isFrozen);
  if (isFrozen && !needsRive) {
    setNeedsRive(true);
  }

  const { setValue: setFrozen } = useRiveBoolean(
    FROZEN_PATH,
    viewModelInstance,
  );
  const setFrozenRef = useRef(setFrozen);
  setFrozenRef.current = setFrozen;
  const { trigger: fireFreezeTrigger, error: freezeTriggerError } =
    useRiveTrigger(FREEZE_TRIGGER_PATH, viewModelInstance);
  const { trigger: fireUnfreezeTrigger, error: unfreezeTriggerError } =
    useRiveTrigger(UNFREEZE_TRIGGER_PATH, viewModelInstance);

  const riveViewRefRef = useRef(riveViewRef);
  riveViewRefRef.current = riveViewRef;
  const fireFreezeRef = useRef(fireFreezeTrigger);
  fireFreezeRef.current = fireFreezeTrigger;
  const fireUnfreezeRef = useRef(fireUnfreezeTrigger);
  fireUnfreezeRef.current = fireUnfreezeTrigger;

  // riveViewRef is set only once the native view is ready to play.
  const canFire =
    Boolean(riveViewRef) &&
    Boolean(viewModelInstance) &&
    freezeTriggerError === null &&
    unfreezeTriggerError === null;

  useEffect(() => {
    if (!canFire) {
      // A view or view model that comes back is treated as a fresh mount:
      // re-apply a freeze, never replay a melt.
      hasFiredRef.current = false;
      return;
    }
    setFrozenRef.current(isFrozenRef.current);
    if (!hasFiredRef.current) {
      hasFiredRef.current = true;
      // A card frozen at mount (or a view that came back) shows the frozen
      // pose set in onInit; only a freeze started this visit plays.
      const playFreeze =
        isFrozenRef.current &&
        !wasFrozenAtMountRef.current &&
        !hasEverFiredRef.current;
      hasEverFiredRef.current = true;
      if (playFreeze) {
        fireFreezeRef.current?.();
      }
      if (isFrozenRef.current) {
        riveViewRefRef.current?.playIfNeeded();
      }
      return;
    }
    if (isFrozenRef.current) {
      fireFreezeRef.current?.();
    } else {
      fireUnfreezeRef.current?.();
    }
    // Once the freeze settles the state machine stops advancing, so a later
    // trigger isn't drawn until the view is nudged back into playing.
    riveViewRefRef.current?.playIfNeeded();
  }, [canFire, isFrozen]);

  // -- Layout ---------------------------------------------------------------
  // The static card's dimensions (for the fallback image).
  const scale = width / CARD_IN_ARTBOARD_WIDTH;
  const cardHeight = CARD_IN_ARTBOARD_HEIGHT * scale;
  // Size the whole artboard so its card lands exactly on the static card.
  const riveWidth = ARTBOARD_WIDTH * scale;
  const riveHeight = ARTBOARD_HEIGHT * scale;
  // Keep the Rive view hidden (static card showing) until the native view
  // says it is ready and has drawn at its final size; its first frames can be
  // drawn before the view is sized, which reads as a brief blow-up. The flag
  // belongs to one native view: a view that drops and comes back is a new
  // ref, so it waits for its own layout again.
  const [laidOutViewRef, setLaidOutViewRef] =
    useState<typeof riveViewRef>(null);
  const hasLaidOut = riveViewRef !== null && laidOutViewRef === riveViewRef;
  useEffect(() => {
    if (!riveViewRef) {
      return;
    }
    let cancelled = false;
    riveViewRef
      .awaitViewReady()
      .then(() => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!cancelled) {
              setLaidOutViewRef(riveViewRef);
            }
          }),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [riveViewRef]);

  const staticOpacity = useRef(new Animated.Value(0)).current;
  const handleStaticArtLoad = useCallback((): void => {
    if (reduceMotionState === true) {
      staticOpacity.setValue(1);
      return;
    }
    Animated.timing(staticOpacity, {
      toValue: 1,
      duration: STATIC_ART_FADE_MS,
      useNativeDriver: true,
    }).start();
  }, [reduceMotionState, staticOpacity]);

  return (
    <Box
      style={[{ width, height: cardHeight }, styles.overflowVisible]}
      testID={testID}
    >
      {(!needsRive || !isRiveReady || !hasLaidOut) && (
        <Animated.View
          style={[
            styles.topLeft,
            { width, height: cardHeight, opacity: staticOpacity },
          ]}
        >
          <Image
            source={useStaticFallback ? fallbackSource : cardFrontFullRes}
            onLoad={handleStaticArtLoad}
            // Explicit size: iOS gives a bundled image its intrinsic size
            // (851×540pt here) when the style sets none, overriding insets.
            // A card frozen at mount (or without Rive) is dimmed like
            // CardImage until the ice shows; a freeze started this visit
            // grows the ice from the clean card.
            style={[
              styles.topLeft,
              { width, height: cardHeight },
              isFrozen &&
                (useStaticFallback || wasFrozenAtMountRef.current) &&
                styles.frozenFallback,
            ]}
            resizeMode="contain"
            accessible={false}
          />
        </Animated.View>
      )}
      {/* Nitro binds the view model when the native view is created, so the
          view mounts only once the instance exists (as the Money card views
          do); a later dataBind would leave the triggers unbound. */}
      {needsRive && animate && riveFile && viewModelInstance && (
        <View
          style={[
            styles.absolute,
            styles.noPointer,
            {
              width: riveWidth,
              height: riveHeight,
              left: -CARD_IN_ARTBOARD_X * scale,
              top: -CARD_IN_ARTBOARD_Y * scale,
            },
            !hasLaidOut && styles.hidden,
          ]}
          pointerEvents="none"
        >
          <RiveView
            style={{ width: riveWidth, height: riveHeight }}
            hybridRef={setHybridRef}
            file={riveFile}
            artboardName={ARTBOARD_NAME}
            stateMachineName={STATE_MACHINE_NAME}
            autoPlay
            fit={Fit.Contain}
            alignment={Alignment.Center}
            dataBind={viewModelInstance}
            onError={handleError}
          />
        </View>
      )}
    </Box>
  );
};

export default CardFreezeUnfreezeAnimation;
