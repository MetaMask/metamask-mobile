package io.metamask.nativeModules.FoxRefreshControl

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.FoxRefreshControlManagerDelegate
import com.facebook.react.viewmanagers.FoxRefreshControlManagerInterface

@ReactModule(name = FoxRefreshControlManager.REACT_CLASS)
class FoxRefreshControlManager :
  ViewGroupManager<FoxRefreshControlLayout>(),
  FoxRefreshControlManagerInterface<FoxRefreshControlLayout> {

  private val delegate: ViewManagerDelegate<FoxRefreshControlLayout> =
    FoxRefreshControlManagerDelegate(this)

  override fun getName(): String = REACT_CLASS

  override fun getDelegate(): ViewManagerDelegate<FoxRefreshControlLayout> = delegate

  override fun createViewInstance(reactContext: ThemedReactContext): FoxRefreshControlLayout =
    FoxRefreshControlLayout(reactContext)

  @ReactProp(name = "refreshing", defaultBoolean = false)
  override fun setRefreshing(view: FoxRefreshControlLayout, value: Boolean) {
    view.setRefreshingState(value)
  }

  @ReactProp(name = "enabled", defaultBoolean = true)
  override fun setEnabled(view: FoxRefreshControlLayout, value: Boolean) {
    view.setRefreshEnabled(value)
  }

  @ReactProp(name = "pullThreshold", defaultFloat = 80f)
  override fun setPullThreshold(view: FoxRefreshControlLayout, value: Float) {
    view.setPullThresholdDp(value)
  }

  @ReactProp(name = "holdHeight", defaultFloat = 80f)
  override fun setHoldHeight(view: FoxRefreshControlLayout, value: Float) {
    view.setHoldHeightDp(value)
  }

  @ReactProp(name = "indicatorTopInset", defaultFloat = 0f)
  override fun setIndicatorTopInset(view: FoxRefreshControlLayout, value: Float) {
    view.setIndicatorTopInsetDp(value)
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> {
    val base = super.getExportedCustomDirectEventTypeConstants()
    val events: MutableMap<String, Any> = base ?: HashMap()
    events[FoxRefreshControlLayout.EVENT_PULL_PROGRESS] =
      mutableMapOf("registrationName" to "onPullProgress")
    events[FoxRefreshControlLayout.EVENT_REFRESH] =
      mutableMapOf("registrationName" to "onRefresh")
    events[FoxRefreshControlLayout.EVENT_PULL_STATE_CHANGE] =
      mutableMapOf("registrationName" to "onPullStateChange")
    return events
  }

  companion object {
    const val REACT_CLASS = "FoxRefreshControl"
  }
}
