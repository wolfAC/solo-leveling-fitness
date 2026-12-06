package dev.wolf.solo_leveling_fitness.app.nativeauth

import android.app.Activity
import android.content.pm.ApplicationInfo
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@InvokeArg
class GoogleArgs {
    lateinit var webClientId: String
}

@InvokeArg
class AppCheckArgs {
    lateinit var apiKey: String
    lateinit var appId: String
    lateinit var projectId: String
    lateinit var messagingSenderId: String
}

/**
 * Google sign-in through Credential Manager and App Check tokens, for the web app
 * (docs/TAURI.md, phase 3). Contract mirrors the Flutter shell's
 * NativeCapabilityHandler: results are `{ idToken }` and `{ token, expireTimeMillis }`,
 * failures reject with a message the web UI can show.
 */
@TauriPlugin
class NativeAuthPlugin(private val activity: Activity) : Plugin(activity) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var appCheckInstalled = false

    @Command
    fun googleSignIn(invoke: Invoke) {
        val args = invoke.parseArgs(GoogleArgs::class.java)
        if (args.webClientId.isBlank()) {
            invoke.reject("Google sign-in is not configured for this build.")
            return
        }
        scope.launch {
            try {
                val option = GetSignInWithGoogleOption.Builder(args.webClientId).build()
                val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
                val credential = CredentialManager.create(activity).getCredential(activity, request).credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val idToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                    invoke.resolve(JSObject().put("idToken", idToken))
                } else {
                    invoke.reject("Google returned no ID token.")
                }
            } catch (e: GetCredentialCancellationException) {
                invoke.reject("Sign-in was cancelled.")
            } catch (e: GetCredentialException) {
                invoke.reject("Google sign-in failed.")
            } catch (e: Exception) {
                invoke.reject("Google sign-in failed.")
            }
        }
    }

    @Command
    fun signOut(invoke: Invoke) {
        scope.launch {
            try {
                CredentialManager.create(activity).clearCredentialState(ClearCredentialStateRequest())
            } catch (_: Exception) {
                // Signing out of Firebase on the web side is what matters.
            }
            invoke.resolve()
        }
    }

    @Command
    fun appCheckToken(invoke: Invoke) {
        val args = invoke.parseArgs(AppCheckArgs::class.java)
        try {
            ensureAppCheck(args)
        } catch (e: Exception) {
            invoke.reject("App Check is not available.")
            return
        }
        FirebaseAppCheck.getInstance().getAppCheckToken(false)
            .addOnSuccessListener { t ->
                invoke.resolve(JSObject().put("token", t.token).put("expireTimeMillis", t.expireTimeMillis))
            }
            .addOnFailureListener { invoke.reject("App Check returned no token.") }
    }

    /** Firebase is only here for App Check, so it is started from public ids sent by the web app. */
    @Synchronized
    private fun ensureAppCheck(args: AppCheckArgs) {
        if (FirebaseApp.getApps(activity).isEmpty()) {
            FirebaseApp.initializeApp(
                activity.applicationContext,
                FirebaseOptions.Builder()
                    .setApiKey(args.apiKey)
                    .setApplicationId(args.appId)
                    .setProjectId(args.projectId)
                    .setGcmSenderId(args.messagingSenderId)
                    .setStorageBucket("${args.projectId}.firebasestorage.app")
                    .build(),
            )
        }
        if (appCheckInstalled) return
        // Debug builds print a debug token to logcat; register it under
        // App Check -> Apps -> Manage debug tokens.
        val debuggable = activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val factory = if (debuggable) {
            DebugAppCheckProviderFactory.getInstance()
        } else {
            PlayIntegrityAppCheckProviderFactory.getInstance()
        }
        FirebaseAppCheck.getInstance().installAppCheckProviderFactory(factory)
        appCheckInstalled = true
    }
}
