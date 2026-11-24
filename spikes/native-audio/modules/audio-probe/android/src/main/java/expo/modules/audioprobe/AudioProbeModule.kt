package expo.modules.audioprobe

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge for the MVP-065 probe. Capture runs in [AudioProbeService] via [ProbeEngine]. */
class AudioProbeModule : Module() {
  private val listener = object : ProbeEngine.Listener {
    override fun onEvent(name: String, body: Map<String, Any?>) {
      sendEvent(name, body)
    }
  }

  private val context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "React context is unavailable", null)

  private fun permission(): String =
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) "granted" else "denied"

  override fun definition() = ModuleDefinition {
    Name("AudioProbe")

    Events("onState", "onStats", "onSpeech")

    OnCreate { ProbeEngine.listener = listener }

    OnDestroy { if (ProbeEngine.listener === listener) ProbeEngine.listener = null }

    OnActivityEntersForeground { ProbeEngine.appState("active") }

    OnActivityEntersBackground { ProbeEngine.appState("background") }

    AsyncFunction("getMicrophonePermission") { permission() }

    // Android runtime permission is requested from JS with PermissionsAndroid.
    AsyncFunction("requestMicrophonePermission") { permission() }

    AsyncFunction("start") { sessionId: String ->
      if (permission() != "granted") {
        throw CodedException("ERR_PERMISSION", "Microphone permission is not granted", null)
      }
      // Must be called from the visible workout-start interaction: Android blocks
      // starting a microphone foreground service from the background.
      val intent = Intent(context, AudioProbeService::class.java)
        .setAction(AudioProbeService.ACTION_START)
        .putExtra(AudioProbeService.EXTRA_SESSION, sessionId)
      context.startForegroundService(intent)
      val generation = ProbeEngine.awaitStart(sessionId, 3000)
        ?: throw CodedException("ERR_START", ProbeEngine.lastError ?: "Capture did not start", null)
      mapOf("sessionId" to sessionId, "generation" to generation, "logFile" to (ProbeEngine.logFileName() ?: ""))
    }

    AsyncFunction("stop") { sessionId: String, reason: String ->
      val summary = ProbeEngine.stop(sessionId, reason)
      context.stopService(Intent(context, AudioProbeService::class.java))
      summary
    }

    AsyncFunction("snapshot") { ProbeEngine.snapshot() }

    AsyncFunction("injectLateCallback") { sessionId: String, delayMs: Int ->
      ProbeEngine.injectLateCallback(sessionId, delayMs.toLong())
    }

    AsyncFunction("logDirectory") { EvidenceLog.directory(context).absolutePath }
  }
}
