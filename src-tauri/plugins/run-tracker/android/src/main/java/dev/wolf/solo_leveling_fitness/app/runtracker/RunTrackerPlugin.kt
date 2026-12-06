package dev.wolf.solo_leveling_fitness.app.runtracker

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject

@InvokeArg
class StartArgs {
    lateinit var channel: Channel
}

/**
 * Background run tracking for the web app (docs/TAURI.md, phase 4). Contract mirrors
 * the Flutter shell's ActivityHandler: `start` streams `RUN_TRACK_TICK`-shaped ticks
 * over the channel, `stop` returns the raw points and the mocked-fix count. The web
 * app asks for location permission first (geolocation plugin); this only checks it.
 */
@TauriPlugin
class RunTrackerPlugin(private val activity: Activity) : Plugin(activity) {
    private val handler = Handler(Looper.getMainLooper())
    private var ticker: Runnable? = null

    @Command
    fun start(invoke: Invoke) {
        val args = invoke.parseArgs(StartArgs::class.java)
        if (!hasLocationPermission()) {
            invoke.reject("Location permission is off.")
            return
        }
        stopTicker()
        RunSession.begin()
        try {
            ContextCompat.startForegroundService(activity, Intent(activity, RunTrackerService::class.java))
        } catch (e: Exception) {
            RunSession.end()
            invoke.reject("Could not start run tracking.")
            return
        }
        startTicker(args.channel)
        invoke.resolve()
    }

    @Command
    fun stop(invoke: Invoke) {
        stopTicker()
        activity.stopService(Intent(activity, RunTrackerService::class.java))
        val run = RunSession.end()
        val points = JSArray()
        run.points.forEach {
            points.put(JSObject().put("lat", it.lat).put("lng", it.lng).put("t", it.t).put("acc", it.acc.toDouble()))
        }
        invoke.resolve(JSObject().put("points", points).put("mockedCount", run.mockedCount).put("distanceM", run.distanceM))
    }

    private fun hasLocationPermission(): Boolean =
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION).any {
            ContextCompat.checkSelfPermission(activity, it) == PackageManager.PERMISSION_GRANTED
        }

    private fun startTicker(channel: Channel) {
        val tick = object : Runnable {
            override fun run() {
                val elapsed = (System.currentTimeMillis() - RunSession.startedAt) / 1000.0
                val distance = RunSession.distanceM
                val payload = JSObject()
                    .put("distanceM", distance)
                    .put("elapsedSec", elapsed)
                    .put("paceSecPerKm", if (distance >= 100) elapsed / (distance / 1000) else JSONObject.NULL)
                try {
                    channel.send(payload)
                } catch (e: Exception) {
                    // The web view is gone; the service keeps recording until `stop`.
                    ticker = null
                    return
                }
                handler.postDelayed(this, 1000)
            }
        }
        ticker = tick
        handler.postDelayed(tick, 1000)
    }

    private fun stopTicker() {
        ticker?.let { handler.removeCallbacks(it) }
        ticker = null
    }
}
