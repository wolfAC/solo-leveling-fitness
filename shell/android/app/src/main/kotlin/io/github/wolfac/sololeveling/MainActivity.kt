package io.github.wolfac.sololeveling

import android.content.res.Configuration
import android.os.Bundle
import android.view.Gravity
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterFragmentActivity

// FlutterFragmentActivity: the health plugin's Health Connect permission
// request needs a FragmentActivity.
class MainActivity : FlutterFragmentActivity() {

    private lateinit var statusBarBackground: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        statusBarBackground = View(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.app_background))
        }

        addContentView(
            statusBarBackground,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                0,
                Gravity.TOP
            )
        )

        ViewCompat.setOnApplyWindowInsetsListener(statusBarBackground) { view, insets ->
            val statusBarInsets = insets.getInsets(WindowInsetsCompat.Type.statusBars())

            view.layoutParams.height = statusBarInsets.top
            view.requestLayout()

            insets
        }

        statusBarBackground.requestApplyInsets()
    }

    // The manifest handles uiMode itself, so a system light/dark switch does
    // not recreate the activity: re-resolve the day/night color here.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        statusBarBackground.setBackgroundColor(ContextCompat.getColor(this, R.color.app_background))
    }
}
