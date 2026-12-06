package dev.wolf.solo_leveling_fitness.app.runtracker

import android.location.Location
import android.os.Build

/**
 * The run in progress. Process-wide, because the foreground service keeps recording
 * even if the activity (and with it the plugin instance) is destroyed.
 *
 * Mirrors the Flutter shell's ActivityHandler: every fix is kept for the server,
 * the live distance only counts fixes within [HUD_ACCURACY_M], and mocked fixes are
 * counted so the server can reject the run. Nothing here is trusted by the server.
 */
object RunSession {
    class Point(val lat: Double, val lng: Double, val t: Long, val acc: Float)

    class Result(val points: List<Point>, val mockedCount: Int, val distanceM: Double)

    /** Fixes worse than this are kept for the server but left out of the live HUD. */
    const val HUD_ACCURACY_M = 30f

    private val lock = Any()
    private val points = ArrayList<Point>()
    private var mocked = 0
    private var distance = 0.0

    @Volatile
    var startedAt = 0L
        private set

    @Volatile
    var active = false
        private set

    val distanceM: Double get() = synchronized(lock) { distance }

    fun begin() {
        synchronized(lock) {
            points.clear()
            mocked = 0
            distance = 0.0
            startedAt = System.currentTimeMillis()
            active = true
        }
    }

    fun add(location: Location) {
        synchronized(lock) {
            if (!active) return
            if (isMock(location)) mocked++
            val prev = points.lastOrNull()
            if (prev != null && location.accuracy <= HUD_ACCURACY_M && prev.acc <= HUD_ACCURACY_M) {
                val out = FloatArray(1)
                Location.distanceBetween(prev.lat, prev.lng, location.latitude, location.longitude, out)
                distance += out[0]
            }
            points.add(Point(location.latitude, location.longitude, location.time, location.accuracy))
        }
    }

    fun end(): Result = synchronized(lock) {
        active = false
        Result(ArrayList(points), mocked, distance)
    }

    @Suppress("DEPRECATION")
    private fun isMock(location: Location): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) location.isMock else location.isFromMockProvider
}
