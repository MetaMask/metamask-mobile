package io.metamask.nativeModules

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Receives the active endpoint map from JS (`app/core/EndpointMap/nativeSync.ts`). */
class EndpointMapModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {

    override fun getName(): String = "EndpointMapNative"

    @ReactMethod
    fun setActiveHostMap(payload: String) {
        EndpointMapStore.update(reactApplicationContext, payload)
    }

    @ReactMethod
    fun clear() {
        EndpointMapStore.clear(reactApplicationContext)
    }
}
