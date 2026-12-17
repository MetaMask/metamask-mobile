package io.metamask.nativeModules

import android.content.Context
import android.net.Uri
import org.json.JSONObject

/**
 * Native copy of the active endpoint map, pushed from JS by [EndpointMapModule] and
 * persisted so transports that run before JS boots (cold-start prefetch, early images)
 * use the same hosts. Only hostname rules are mirrored; JS stays the source of truth.
 */
object EndpointMapStore {
    const val CIRRUSWAY_HEADER = "X-Cirrusway-Key"

    private const val PREFS_NAME = "MMEndpointMap"
    private const val PREFS_PAYLOAD_KEY = "active_host_map"
    private const val CIRRUSWAY_SUFFIX = ".cirrusway.com"

    private data class State(
        val exactHosts: Map<String, String>,
        val suffixRules: List<Pair<String, String>>,
        val key: String,
    )

    private val EMPTY = State(emptyMap(), emptyList(), "")

    @Volatile
    private var state = EMPTY

    @Volatile
    private var loaded = false

    /** Loads the persisted map once. Safe to call from any thread. */
    fun load(context: Context) {
        if (loaded) return
        synchronized(this) {
            if (loaded) return
            val payload = prefs(context).getString(PREFS_PAYLOAD_KEY, null)
            state = payload?.let { parse(it) } ?: EMPTY
            loaded = true
        }
    }

    /** Applies and persists a JS payload. Invalid payloads leave the current map in place. */
    fun update(context: Context, payload: String): Boolean {
        val next = parse(payload) ?: return false
        synchronized(this) {
            prefs(context).edit().putString(PREFS_PAYLOAD_KEY, payload).apply()
            state = next
            loaded = true
        }
        return true
    }

    fun clear(context: Context) {
        synchronized(this) {
            prefs(context).edit().remove(PREFS_PAYLOAD_KEY).apply()
            state = EMPTY
            loaded = true
        }
    }

    /** Returns the mapped hostname for [host], or null when the active map leaves it alone. */
    fun targetHost(host: String): String? {
        val current = state
        val normalized = host.lowercase()
        current.exactHosts[normalized]?.let { return it }
        for ((suffix, replacement) in current.suffixRules) {
            if (normalized.length > suffix.length && normalized.endsWith(suffix)) {
                return normalized.substring(0, normalized.length - suffix.length) + replacement
            }
        }
        return null
    }

    /** Returns the Cirrusway key when [host] is a Cirrusway edge host reached over HTTP(S). */
    fun keyFor(scheme: String, host: String): String? {
        val key = state.key
        if (key.isEmpty()) return null
        if (scheme != "https" && scheme != "http") return null
        return if (host.lowercase().endsWith(CIRRUSWAY_SUFFIX)) key else null
    }

    /** Rewrites [url] for the active map. Unparseable or unmapped URLs are returned unchanged. */
    fun rewrite(url: String): String {
        val uri = Uri.parse(url)
        val host = uri.host ?: return url
        val target = targetHost(host) ?: return url
        val authority = if (uri.port == -1) target else "$target:${uri.port}"
        return uri.buildUpon().encodedAuthority(authority).build().toString()
    }

    /** Headers a request to [url] needs on the active map. */
    fun headersFor(url: String): Map<String, String> {
        val uri = Uri.parse(url)
        val key = keyFor(uri.scheme?.lowercase() ?: "", uri.host ?: "") ?: return emptyMap()
        return mapOf(CIRRUSWAY_HEADER to key)
    }

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun parse(payload: String): State? {
        return try {
            val json = JSONObject(payload)
            val rules = json.optJSONArray("rules") ?: return null
            val exactHosts = mutableMapOf<String, String>()
            val suffixRules = mutableListOf<Pair<String, String>>()
            for (index in 0 until rules.length()) {
                val rule = rules.optJSONObject(index) ?: continue
                val from = rule.optString("from").lowercase()
                val to = rule.optString("to").lowercase()
                if (from.isEmpty() || to.isEmpty()) continue
                when (rule.optString("match")) {
                    "exact" -> exactHosts[from] = to
                    "suffix" -> suffixRules.add(from to to)
                }
            }
            State(exactHosts, suffixRules, json.optString("key").trim())
        } catch (_: Exception) {
            null
        }
    }
}
