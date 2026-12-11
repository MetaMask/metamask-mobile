package io.metamask.nativeModules

import android.content.Context
import android.net.ConnectivityManager
import android.net.DnsResolver
import android.net.Network
import android.os.Build
import android.os.CancellationSignal
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Resolves a hostname with the system resolver and returns the raw A and AAAA answers.
 * Used to detect forged DNS answers before any connection is made.
 *
 * On API 29+ A and AAAA are queried separately through [DnsResolver] so that AAAA answers
 * are not dropped by AI_ADDRCONFIG on IPv4-only networks (a forged `2001::` AAAA must stay
 * visible). Older devices fall back to [InetAddress.getAllByName].
 */
class DnsResolverModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {

    private val executor = Executors.newCachedThreadPool()

    override fun getName(): String = "DnsResolver"

    @ReactMethod
    fun resolveHost(hostname: String, timeoutMs: Double, promise: Promise) {
        if (hostname.isBlank()) {
            promise.reject(CODE_INVALID_HOSTNAME, "Hostname is empty")
            return
        }

        val settled = AtomicBoolean(false)
        val timeout = timeoutMs.toLong().coerceAtLeast(1L)

        executor.execute {
            try {
                val addresses = lookup(hostname, timeout)
                if (settled.compareAndSet(false, true)) {
                    promise.resolve(
                        Arguments.createMap().apply {
                            putArray("a", Arguments.fromList(addresses.filterIsInstance<Inet4Address>().mapNotNull { it.hostAddress }.distinct()))
                            putArray("aaaa", Arguments.fromList(addresses.filterIsInstance<Inet6Address>().mapNotNull { it.hostAddress }.distinct()))
                        },
                    )
                }
            } catch (error: LookupTimeoutException) {
                if (settled.compareAndSet(false, true)) {
                    promise.reject(CODE_TIMEOUT, "DNS lookup timed out", error)
                }
            } catch (error: Exception) {
                if (settled.compareAndSet(false, true)) {
                    promise.reject(CODE_LOOKUP_FAILED, error.message ?: "DNS lookup failed", error)
                }
            }
        }

        // Covers the getAllByName fallback, which cannot be cancelled.
        executor.execute {
            try {
                Thread.sleep(timeout)
            } catch (_: InterruptedException) {
                return@execute
            }
            if (settled.compareAndSet(false, true)) {
                promise.reject(CODE_TIMEOUT, "DNS lookup timed out")
            }
        }
    }

    private fun lookup(hostname: String, timeoutMs: Long): List<InetAddress> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val connectivityManager =
                reactApplicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val network = connectivityManager?.activeNetwork
            if (network != null) {
                return lookupWithDnsResolver(network, hostname, timeoutMs)
            }
        }
        return InetAddress.getAllByName(hostname).toList()
    }

    @Suppress("NewApi")
    private fun lookupWithDnsResolver(network: Network, hostname: String, timeoutMs: Long): List<InetAddress> {
        val resolver = DnsResolver.getInstance()
        val types = intArrayOf(DnsResolver.TYPE_A, DnsResolver.TYPE_AAAA)
        val latch = CountDownLatch(types.size)
        val results = java.util.Collections.synchronizedList(mutableListOf<InetAddress>())
        val errors = java.util.Collections.synchronizedList(mutableListOf<DnsResolver.DnsException>())
        val cancellation = CancellationSignal()

        types.forEach { type ->
            resolver.query(
                network,
                hostname,
                type,
                DnsResolver.FLAG_EMPTY,
                executor,
                cancellation,
                object : DnsResolver.Callback<List<InetAddress>> {
                    override fun onAnswer(answer: List<InetAddress>, rcode: Int) {
                        results.addAll(answer)
                        latch.countDown()
                    }

                    override fun onError(error: DnsResolver.DnsException) {
                        errors.add(error)
                        latch.countDown()
                    }
                },
            )
        }

        if (!latch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
            cancellation.cancel()
            throw LookupTimeoutException()
        }
        // A failure of only one record type is not fatal: a clean answer for the other type is still usable.
        if (results.isEmpty() && errors.isNotEmpty()) {
            throw errors.first()
        }
        return results.toList()
    }

    private class LookupTimeoutException : Exception()

    companion object {
        private const val CODE_INVALID_HOSTNAME = "INVALID_HOSTNAME"
        private const val CODE_TIMEOUT = "TIMEOUT"
        private const val CODE_LOOKUP_FAILED = "LOOKUP_FAILED"
    }
}
