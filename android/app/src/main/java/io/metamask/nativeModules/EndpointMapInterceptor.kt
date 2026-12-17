package io.metamask.nativeModules

import java.io.IOException
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Application interceptor for React Native's shared OkHttp client (XHR, Fresco images,
 * expo-image's Glide loader). Swaps mapped hosts for the active endpoint map and attaches
 * the Cirrusway key to Cirrusway edge hosts.
 */
class EndpointMapInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val url = request.url
        val targetHost = EndpointMapStore.targetHost(url.host)
        val targetUrl = if (targetHost != null) url.newBuilder().host(targetHost).build() else url
        val key = EndpointMapStore.keyFor(targetUrl.scheme, targetUrl.host)
        if (targetHost == null && key == null) {
            return chain.proceed(request)
        }
        val builder = request.newBuilder().url(targetUrl)
        if (key != null) {
            builder.header(EndpointMapStore.CIRRUSWAY_HEADER, key)
        }
        return chain.proceed(builder.build())
    }
}

/**
 * Network interceptor that sees each redirect hop. A redirect on a request carrying the
 * Cirrusway key fails instead of being followed, so the key never leaves the edge
 * (mirrors `redirect: 'error'` on the JS side).
 */
class EndpointMapRedirectGuard : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val response = chain.proceed(request)
        if (response.isRedirect && request.header(EndpointMapStore.CIRRUSWAY_HEADER) != null) {
            response.close()
            throw IOException("Redirect rejected for a Cirrusway request")
        }
        return response
    }
}
