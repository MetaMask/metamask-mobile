package io.metamask.nativeModules.FoxRefreshControl

import android.graphics.Rect
import android.os.SystemClock
import android.view.View
import android.view.animation.PathInterpolator
import androidx.core.view.NestedScrollingParent3
import androidx.core.view.NestedScrollingParentHelper
import androidx.core.view.ViewCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.Event
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Custom Fabric pull-to-refresh container for Android implementing
 * [NestedScrollingParent3]. Keeps native Android overscroll/edge-stretch
 * intact while smoothly translating the scrollable content and Fox indicator
 * on the UI thread.
 *
 * Expected child order:
 * - child 0: Scrollable content wrapper
 * - child 1: Fox indicator view (overlay, pointerEvents="none")
 */
class FoxRefreshControlLayout(
  private val reactContext: ThemedReactContext,
) : ReactViewGroup(reactContext), NestedScrollingParent3 {

  private val nestedScrollingParentHelper = NestedScrollingParentHelper(this)

  private var refreshEnabled: Boolean = true
  private var pullThresholdPx: Float = PixelUtil.toPixelFromDIP(DEFAULT_PULL_THRESHOLD_DP)
  private var holdHeightPx: Float = PixelUtil.toPixelFromDIP(DEFAULT_HOLD_HEIGHT_DP)
  private var indicatorTopInsetPx: Float = 0f
  private val minVisiblePullPx: Float = PixelUtil.toPixelFromDIP(MIN_VISIBLE_PULL_DP)
  private val indicatorClipRect = Rect()

  private var rawPullPx: Float = 0f
  private var currentPullPx: Float = 0f
  private var isNestedScrolling: Boolean = false
  private var isPulling: Boolean = false
  private var thresholdReached: Boolean = false
  private var isRefreshing: Boolean = false
  private var isRetracting: Boolean = false
  private var pendingEndRefreshing: Boolean = false
  private var lastEmittedProgress: Int = -1

  private var animationRunnable: Runnable? = null
  private var animationGeneration: Int = 0

  init {
    clipChildren = true
  }

  fun setRefreshEnabled(enabled: Boolean) {
    refreshEnabled = enabled
  }

  fun setPullThresholdDp(thresholdDp: Float) {
    pullThresholdPx = max(1f, PixelUtil.toPixelFromDIP(thresholdDp))
  }

  fun setHoldHeightDp(holdHeightDp: Float) {
    holdHeightPx = max(1f, PixelUtil.toPixelFromDIP(holdHeightDp))
    if (isRefreshing && !isNestedScrolling) {
      animatePullTo(holdHeightPx, RETRACT_DURATION_MS, null)
    } else {
      applyPullVisuals()
    }
  }

  fun setIndicatorTopInsetDp(insetDp: Float) {
    indicatorTopInsetPx = max(0f, PixelUtil.toPixelFromDIP(insetDp))
    applyPullVisuals()
  }

  fun setRefreshingState(refreshing: Boolean) {
    if (refreshing) {
      pendingEndRefreshing = false
      if (!isRefreshing) {
        isRefreshing = true
        isPulling = false
        thresholdReached = false
        isRetracting = false
        animatePullTo(holdHeightPx, SETTLE_DURATION_MS, null)
      }
    } else {
      if (!isRefreshing && currentPullPx <= 0.5f) {
        return
      }
      isRefreshing = false
      if (isNestedScrolling) {
        pendingEndRefreshing = true
      } else {
        retractToRest()
      }
    }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    cancelAnimator()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    applyPullVisuals()
  }

  // region NestedScrollingParent (v1 - used by platform ScrollView / ReactScrollView)

  override fun onStartNestedScroll(child: View, target: View, nestedScrollAxes: Int): Boolean =
    onStartNestedScroll(child, target, nestedScrollAxes, ViewCompat.TYPE_TOUCH)

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int) {
    onNestedScrollAccepted(child, target, axes, ViewCompat.TYPE_TOUCH)
  }

  override fun onStopNestedScroll(target: View) {
    onStopNestedScroll(target, ViewCompat.TYPE_TOUCH)
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray) {
    onNestedPreScroll(target, dx, dy, consumed, ViewCompat.TYPE_TOUCH)
  }

  override fun onNestedScroll(
    target: View,
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
  ) {
    onNestedScroll(
      target,
      dxConsumed,
      dyConsumed,
      dxUnconsumed,
      dyUnconsumed,
      ViewCompat.TYPE_TOUCH,
    )
  }

  override fun onNestedPreFling(target: View, velocityX: Float, velocityY: Float): Boolean =
    isPulling || rawPullPx > 0f

  // endregion

  // region NestedScrollingParent3

  override fun onStartNestedScroll(child: View, target: View, axes: Int, type: Int): Boolean {
    return refreshEnabled &&
      type == ViewCompat.TYPE_TOUCH &&
      (axes and ViewCompat.SCROLL_AXIS_VERTICAL) != 0
  }

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int, type: Int) {
    nestedScrollingParentHelper.onNestedScrollAccepted(child, target, axes, type)
    if (type == ViewCompat.TYPE_TOUCH) {
      isNestedScrolling = true
      if (!isRefreshing && !isRetracting) {
        cancelAnimator()
      }
    }
  }

  override fun onStopNestedScroll(target: View, type: Int) {
    nestedScrollingParentHelper.onStopNestedScroll(target, type)
    if (type != ViewCompat.TYPE_TOUCH) {
      return
    }
    isNestedScrolling = false

    if (pendingEndRefreshing) {
      pendingEndRefreshing = false
      retractToRest()
      return
    }

    if (!isPulling) {
      return
    }

    isPulling = false
    val shouldCommit = refreshEnabled && (thresholdReached || rawPullPx >= pullThresholdPx)
    thresholdReached = false

    if (shouldCommit) {
      isRefreshing = true
      lastEmittedProgress = -1
      animatePullTo(holdHeightPx, SETTLE_DURATION_MS, null)
      dispatchRefreshEvent()
    } else {
      rawPullPx = 0f
      lastEmittedProgress = -1
      dispatchPullStateChangeEvent(STATE_CANCELLED)
      animatePullTo(0f, RETRACT_DURATION_MS, null)
    }
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray, type: Int) {
    if (type != ViewCompat.TYPE_TOUCH || isRefreshing || isRetracting) {
      return
    }

    // User is dragging back up while pulled down: consume dy to collapse the
    // pull header smoothly before the child begins scrolling down.
    if (dy > 0 && rawPullPx > 0f) {
      val consumedY = min(dy.toFloat(), rawPullPx)
      rawPullPx = max(0f, rawPullPx - consumedY)
      consumed[1] += consumedY.roundToInt()
      updatePullFromRaw()
    }
  }

  override fun onNestedScroll(
    target: View,
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    type: Int,
    consumed: IntArray,
  ) {
    if (type != ViewCompat.TYPE_TOUCH || !refreshEnabled || isRefreshing || isRetracting) {
      return
    }

    // Pulling down past the top edge of the scrollable.
    if (dyUnconsumed < 0) {
      rawPullPx += -dyUnconsumed.toFloat()
      consumed[1] += dyUnconsumed
      updatePullFromRaw()
    }
  }

  override fun onNestedScroll(
    target: View,
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    type: Int,
  ) {
    onNestedScroll(
      target,
      dxConsumed,
      dyConsumed,
      dxUnconsumed,
      dyUnconsumed,
      type,
      IntArray(2),
    )
  }

  override fun getNestedScrollAxes(): Int = nestedScrollingParentHelper.nestedScrollAxes

  // endregion

  private fun updatePullFromRaw() {
    val nextPullPx = computeResistedPull(rawPullPx)
    currentPullPx = nextPullPx
    applyPullVisuals()

    if (rawPullPx > 0f) {
      if (!isPulling) {
        isPulling = true
        thresholdReached = false
        lastEmittedProgress = -1
        dispatchPullStateChangeEvent(STATE_PULLING)
      }

      val progress = min(max((rawPullPx / pullThresholdPx) * 100.0, 0.0), 100.0)
      val roundedProgress = progress.roundToInt()
      if (roundedProgress != lastEmittedProgress) {
        lastEmittedProgress = roundedProgress
        dispatchPullProgressEvent(
          progress = progress,
          distanceDp = PixelUtil.toDIPFromPixel(currentPullPx).toDouble(),
          pulling = true,
        )
      }

      if (progress >= 100.0 && !thresholdReached) {
        thresholdReached = true
        dispatchPullStateChangeEvent(STATE_THRESHOLD)
      } else if (progress < 100.0 && thresholdReached) {
        thresholdReached = false
      }
    } else if (isPulling) {
      isPulling = false
      thresholdReached = false
      lastEmittedProgress = -1
      dispatchPullProgressEvent(progress = 0.0, distanceDp = 0.0, pulling = false)
      dispatchPullStateChangeEvent(STATE_CANCELLED)
    }
  }

  private fun computeResistedPull(rawPx: Float): Float {
    if (rawPx <= pullThresholdPx) {
      return rawPx
    }
    return pullThresholdPx + (rawPx - pullThresholdPx) * PULL_RESISTANCE
  }

  private fun retractToRest() {
    if (currentPullPx <= 0.5f) {
      rawPullPx = 0f
      currentPullPx = 0f
      isRetracting = false
      lastEmittedProgress = -1
      applyPullVisuals()
      dispatchPullStateChangeEvent(STATE_IDLE)
      return
    }

    isRetracting = true
    rawPullPx = 0f
    animatePullTo(0f, RETRACT_DURATION_MS) {
      isRetracting = false
      lastEmittedProgress = -1
      dispatchPullStateChangeEvent(STATE_IDLE)
    }
  }

  private fun animatePullTo(
    targetPx: Float,
    durationMs: Long,
    onComplete: (() -> Unit)?,
  ) {
    cancelAnimator()
    val startPx = currentPullPx
    if (kotlin.math.abs(targetPx - startPx) < 0.5f || durationMs <= 0L) {
      currentPullPx = targetPx
      applyPullVisuals()
      onComplete?.invoke()
      return
    }

    val generation = ++animationGeneration
    val startTimeMs = SystemClock.uptimeMillis()
    val frameStep =
      object : Runnable {
        override fun run() {
          if (generation != animationGeneration) {
            return
          }
          val elapsedMs = SystemClock.uptimeMillis() - startTimeMs
          val rawFraction = min(1f, max(0f, elapsedMs.toFloat() / durationMs.toFloat()))
          val eased = SPRING_EASE_INTERPOLATOR.getInterpolation(rawFraction)
          currentPullPx = startPx + (targetPx - startPx) * eased
          applyPullVisuals()

          if (rawFraction < 1f) {
            postOnAnimation(this)
          } else {
            animationRunnable = null
            currentPullPx = targetPx
            applyPullVisuals()
            onComplete?.invoke()
          }
        }
      }

    animationRunnable = frameStep
    postOnAnimation(frameStep)
  }

  private fun cancelAnimator() {
    animationGeneration++
    animationRunnable?.let { removeCallbacks(it) }
    animationRunnable = null
  }

  private fun applyPullVisuals() {
    val contentView = if (childCount >= 1) getChildAt(0) else null
    val indicatorView = if (childCount >= 2) getChildAt(1) else null

    contentView?.translationY = currentPullPx

    if (indicatorView != null) {
      val slotHeight = if (indicatorView.height > 0) indicatorView.height.toFloat() else holdHeightPx
      // Center the indicator in the revealed gap [0, currentPullPx], sliding
      // smoothly from behind the indicatorTopInset wall without overlapping
      // floating headers or tab bars.
      val centeredY = (currentPullPx - slotHeight) * 0.5f
      val slideInY = currentPullPx - slotHeight
      val nextTranslationY = if (currentPullPx <= slotHeight) slideInY else centeredY
      indicatorView.translationY = nextTranslationY

      if (indicatorView.width > 0 && indicatorView.height > 0) {
        val wallLocalY = (indicatorTopInsetPx - indicatorView.top - nextTranslationY).roundToInt()
        val floorLocalY =
          (indicatorTopInsetPx + currentPullPx - indicatorView.top - nextTranslationY).roundToInt()
        val clipTop = max(0, min(wallLocalY, indicatorView.height))
        val clipBottom = max(clipTop, min(floorLocalY, indicatorView.height))
        if (clipTop > 0 || clipBottom < indicatorView.height) {
          indicatorClipRect.set(0, clipTop, indicatorView.width, clipBottom)
          indicatorView.clipBounds = indicatorClipRect
        } else if (indicatorView.clipBounds != null) {
          indicatorView.clipBounds = null
        }
      }

      indicatorView.alpha =
        if (currentPullPx >= minVisiblePullPx || isRefreshing || isRetracting) 1f else 0f
    }
  }

  private fun dispatchPullProgressEvent(progress: Double, distanceDp: Double, pulling: Boolean) {
    val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(reactContext, id) ?: return
    val surfaceId = UIManagerHelper.getSurfaceId(this)
    dispatcher.dispatchEvent(PullProgressEvent(surfaceId, id, progress, distanceDp, pulling))
  }

  private fun dispatchRefreshEvent() {
    val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(reactContext, id) ?: return
    val surfaceId = UIManagerHelper.getSurfaceId(this)
    dispatcher.dispatchEvent(RefreshEvent(surfaceId, id))
  }

  private fun dispatchPullStateChangeEvent(state: String) {
    val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(reactContext, id) ?: return
    val surfaceId = UIManagerHelper.getSurfaceId(this)
    dispatcher.dispatchEvent(PullStateChangeEvent(surfaceId, id, state))
  }

  private class PullProgressEvent(
    surfaceId: Int,
    viewTag: Int,
    private val progress: Double,
    private val distance: Double,
    private val isPulling: Boolean,
  ) : Event<PullProgressEvent>(surfaceId, viewTag) {
    override fun getEventName(): String = EVENT_PULL_PROGRESS

    override fun getEventData(): WritableMap =
      Arguments.createMap().apply {
        putDouble("progress", progress)
        putDouble("distance", distance)
        putBoolean("isPulling", isPulling)
      }
  }

  private class RefreshEvent(
    surfaceId: Int,
    viewTag: Int,
  ) : Event<RefreshEvent>(surfaceId, viewTag) {
    override fun getEventName(): String = EVENT_REFRESH

    override fun getEventData(): WritableMap = Arguments.createMap()
  }

  private class PullStateChangeEvent(
    surfaceId: Int,
    viewTag: Int,
    private val state: String,
  ) : Event<PullStateChangeEvent>(surfaceId, viewTag) {
    override fun getEventName(): String = EVENT_PULL_STATE_CHANGE

    override fun getEventData(): WritableMap =
      Arguments.createMap().apply {
        putString("state", state)
      }
  }

  companion object {
    const val EVENT_PULL_PROGRESS = "topPullProgress"
    const val EVENT_REFRESH = "topRefresh"
    const val EVENT_PULL_STATE_CHANGE = "topPullStateChange"

    private const val STATE_PULLING = "pulling"
    private const val STATE_THRESHOLD = "threshold"
    private const val STATE_CANCELLED = "cancelled"
    private const val STATE_IDLE = "idle"

    private const val DEFAULT_PULL_THRESHOLD_DP = 80f
    private const val DEFAULT_HOLD_HEIGHT_DP = 80f
    private const val MIN_VISIBLE_PULL_DP = 16f
    private const val PULL_RESISTANCE = 0.25f
    private const val SETTLE_DURATION_MS = 220L
    private const val RETRACT_DURATION_MS = 350L

    private val SPRING_EASE_INTERPOLATOR = PathInterpolator(0.25f, 0.1f, 0.25f, 1f)
  }
}
