package dev.wolf.solo_leveling_fitness.app

import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

class MainActivity : TauriActivity() {
  @Volatile private var webView: WebView? = null
  private var startedAt = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    startedAt = SystemClock.elapsedRealtime()
    // Keep the splash (with its spinning ring) up until the page has loaded,
    // but never longer than MAX_SPLASH_MS so a stuck load cannot trap the user.
    installSplashScreen().setKeepOnScreenCondition {
      val loaded = (webView?.progress ?: 0) >= 100
      !loaded && SystemClock.elapsedRealtime() - startedAt < MAX_SPLASH_MS
    }
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    // No stretch/glow at the scroll ends: it deforms the whole surface, tab bar included.
    webView.overScrollMode = View.OVER_SCROLL_NEVER
  }

  private companion object {
    const val MAX_SPLASH_MS = 6000L
  }
}
