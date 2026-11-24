package expo.modules.audioprobe

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong
import kotlin.math.sqrt

/**
 * Level-only capture engine (Android counterpart of iOS `AudioProbe`).
 *
 * Privacy: PCM buffers are reduced to an RMS level on the capture thread and discarded.
 * Every buffer/callback is bound to the session `generation` it was created for;
 * anything arriving after stop/restart is counted in `staleDropped` and never emitted.
 */
object ProbeEngine {
  interface Listener {
    fun onEvent(name: String, body: Map<String, Any?>)
  }

  @Volatile var listener: Listener? = null
  @Volatile var lastError: String? = null

  private const val SAMPLE_RATE = 16_000
  private const val CHUNK = SAMPLE_RATE / 10 // 100 ms of mono 16-bit samples

  private val lock = Object()
  private val main = Handler(Looper.getMainLooper())
  private var generation = 0
  private var sessionId: String? = null
  private var startLatch: CountDownLatch? = null
  private var record: AudioRecord? = null
  private var thread: Thread? = null
  private var timer: ScheduledExecutorService? = null
  private var log: EvidenceLog? = null
  private var stats = Stats()
  private var vad = Vad()
  private var appState = "active"
  private var locked = false
  private var silenced = false
  private var stalled = false
  private var appContext: Context? = null
  private var recordingCallback: AudioManager.AudioRecordingCallback? = null
  private var deviceCallback: AudioDeviceCallback? = null
  private var screenReceiver: BroadcastReceiver? = null

  // ---- Public API -----------------------------------------------------------------

  /** Called by the service after startForeground. Returns false if capture failed. */
  @SuppressLint("MissingPermission") // checked in AudioProbeModule.start before the service starts
  fun start(context: Context, id: String): Boolean = synchronized(lock) {
    if (sessionId != null) stopLocked("replaced_by_new_session")
    lastError = null
    appContext = context
    val minBuffer = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val recorder = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT, max(minBuffer, CHUNK * 2 * 4))
    } catch (e: Exception) {
      return fail("AudioRecord init failed: ${e.message}")
    }
    if (recorder.state != AudioRecord.STATE_INITIALIZED) {
      recorder.release()
      return fail("AudioRecord not initialized")
    }
    generation += 1
    sessionId = id
    stats = Stats()
    vad = Vad()
    silenced = false
    stalled = false
    log = EvidenceLog(context, id)
    log?.write(mapOf("type" to "header") + environment(context, recorder))
    try {
      recorder.startRecording()
    } catch (e: Exception) {
      recorder.release()
      sessionId = null
      return fail("startRecording failed: ${e.message}")
    }
    record = recorder
    val gen = generation
    thread = Thread({ readLoop(recorder, gen) }, "spotr-audio-probe").also { it.start() }
    registerCallbacks(context, recorder, gen)
    timer = Executors.newSingleThreadScheduledExecutor().also {
      it.scheduleWithFixedDelay({ tick(gen) }, 5, 5, TimeUnit.SECONDS)
    }
    recordState("started", mapOf("route" to routeName(recorder.routedDevice)))
    startLatch?.countDown()
    true
  }

  /** Waits for the service to start capture for [id]; returns its generation, or null. */
  fun awaitStart(id: String, timeoutMs: Long): Int? {
    val latch = synchronized(lock) {
      if (sessionId == id) return generation
      CountDownLatch(1).also { startLatch = it }
    }
    latch.await(timeoutMs, TimeUnit.MILLISECONDS)
    synchronized(lock) {
      startLatch = null
      return if (sessionId == id) generation else null
    }
  }

  fun stop(id: String?, reason: String): Map<String, Any?> = synchronized(lock) {
    if (id != null && id != sessionId) {
      stats.staleDropped += 1
      return mapOf("ignored" to true, "reason" to "not_active_session")
    }
    if (sessionId == null) return mapOf("ignored" to true, "reason" to "not_running")
    stopLocked(reason)
  }

  fun snapshot(): Map<String, Any?> = synchronized(lock) { statsPayload() }

  fun appState(state: String) = synchronized(lock) {
    appState = state
    if (sessionId != null) recordState("app_$state", emptyMap())
  }

  fun logFileName(): String? = synchronized(lock) { log?.file?.name }

  fun injectLateCallback(id: String, delayMs: Long) {
    val gen = synchronized(lock) { if (id == sessionId) generation else -1 }
    main.postDelayed({
      synchronized(lock) {
        if (gen != generation || sessionId == null) {
          stats.staleDropped += 1
          recordState("late_callback_dropped", mapOf("delayMs" to delayMs))
        } else {
          send("onSpeech", mapOf("synthetic" to true, "durationMs" to 0, "peakDb" to 0))
        }
      }
    }, delayMs)
  }

  // ---- Capture ----------------------------------------------------------------------

  private fun readLoop(recorder: AudioRecord, gen: Int) {
    val buffer = ShortArray(CHUNK)
    while (true) {
      val n = try { recorder.read(buffer, 0, buffer.size) } catch (e: Exception) { -1 }
      if (n < 0) {
        synchronized(lock) {
          if (gen == generation && sessionId != null) recordState("read_error", mapOf("code" to n))
        }
        return
      }
      var sum = 0.0
      for (i in 0 until n) {
        val s = buffer[i] / 32768.0
        sum += s * s
      }
      val rms = if (n > 0) sqrt(sum / n) else 0.0
      val host = SystemClock.elapsedRealtimeNanos()
      synchronized(lock) {
        if (gen != generation || sessionId == null) {
          stats.staleDropped += 1
          return
        }
        ingest(n, rms, host)
      }
    }
  }

  private fun ingest(frames: Int, rms: Double, hostNanos: Long) {
    val seconds = frames.toDouble() / SAMPLE_RATE
    stats.lastBufferNanos?.let { last ->
      val delta = (hostNanos - last) / 1e9
      if (delta > seconds * 2 + 0.25) {
        val gapMs = (delta - seconds) * 1000
        stats.gaps += 1
        stats.maxGapMs = max(stats.maxGapMs, gapMs)
        log?.write(mapOf("type" to "gap", "gapMs" to gapMs.roundToLong(), "silenced" to silenced, "appState" to appState))
      }
    }
    if (stalled) {
      stalled = false
      recordState("stall_recovered", emptyMap())
    }
    stats.lastBufferNanos = hostNanos
    stats.buffers += 1
    stats.capturedSeconds += seconds
    val db = 20 * log10(max(rms, 1e-9))
    stats.levelSum += db
    stats.levelCount += 1
    stats.peakDb = max(stats.peakDb, db)
    vad.feed(db, seconds)?.let { (duration, peak) ->
      stats.speechSegments += 1
      send("onSpeech", mapOf("synthetic" to false, "durationMs" to (duration * 1000).roundToLong(),
        "peakDb" to peak.roundToLong(), "appState" to appState, "locked" to locked))
    }
  }

  private fun stopLocked(reason: String): Map<String, Any?> {
    val recorder = record
    record = null
    try { recorder?.stop() } catch (_: Exception) {}
    recorder?.release() // unblocks read(); the loop then sees a new generation and exits
    timer?.shutdownNow()
    timer = null
    unregisterCallbacks()
    val summary = statsPayload()
    recordState("stopped", mapOf("reason" to reason, "summary" to summary))
    log?.close()
    log = null
    sessionId = null
    generation += 1
    thread = null
    return summary
  }

  private fun fail(message: String): Boolean {
    lastError = message
    startLatch?.countDown()
    return false
  }

  // ---- Lifecycle observers ---------------------------------------------------------

  private fun registerCallbacks(context: Context, recorder: AudioRecord, gen: Int) {
    val audio = context.getSystemService(AudioManager::class.java)
    // Detects another app or a phone call taking the microphone (we keep "recording" silence).
    val rc = object : AudioManager.AudioRecordingCallback() {
      override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>) {
        synchronized(lock) {
          if (gen != generation || sessionId == null) return
          val mine = configs.firstOrNull { it.clientAudioSessionId == recorder.audioSessionId } ?: return
          if (mine.isClientSilenced != silenced) {
            silenced = mine.isClientSilenced
            if (silenced) stats.interruptions += 1
            recordState(if (silenced) "interrupted" else "interruption_ended", emptyMap())
          }
        }
      }
    }
    audio.registerAudioRecordingCallback(rc, main)
    recordingCallback = rc
    val dc = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = routeChanged(gen, recorder)
      override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = routeChanged(gen, recorder)
    }
    audio.registerAudioDeviceCallback(dc, main)
    deviceCallback = dc
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        synchronized(lock) {
          if (gen != generation || sessionId == null) return
          when (intent.action) {
            Intent.ACTION_SCREEN_OFF -> { locked = true; recordState("device_locked", emptyMap()) }
            Intent.ACTION_USER_PRESENT -> { locked = false; recordState("device_unlocked", emptyMap()) }
            Intent.ACTION_SCREEN_ON -> recordState("screen_on", emptyMap())
          }
        }
      }
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_USER_PRESENT)
    }
    context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    screenReceiver = receiver
  }

  private fun routeChanged(gen: Int, recorder: AudioRecord) = synchronized(lock) {
    if (gen != generation || sessionId == null) return@synchronized
    stats.routeChanges += 1
    recordState("route_changed", mapOf("route" to routeName(recorder.routedDevice)))
  }

  private fun unregisterCallbacks() {
    val context = appContext ?: return
    val audio = context.getSystemService(AudioManager::class.java)
    recordingCallback?.let { audio.unregisterAudioRecordingCallback(it) }
    deviceCallback?.let { audio.unregisterAudioDeviceCallback(it) }
    screenReceiver?.let { try { context.unregisterReceiver(it) } catch (_: Exception) {} }
    recordingCallback = null
    deviceCallback = null
    screenReceiver = null
  }

  // ---- Timer, payloads, logging ----------------------------------------------------

  private fun tick(gen: Int) = synchronized(lock) {
    if (gen != generation || sessionId == null) return@synchronized
    val last = stats.lastBufferNanos
    if (!silenced && !stalled && last != null && SystemClock.elapsedRealtimeNanos() - last > 2_000_000_000L) {
      stalled = true
      stats.stalls += 1
      recordState("stalled", mapOf("silentForMs" to (SystemClock.elapsedRealtimeNanos() - last) / 1_000_000))
    }
    val payload = statsPayload()
    log?.write(mapOf("type" to "stats") + payload)
    send("onStats", payload)
  }

  private fun statsPayload(): Map<String, Any?> {
    val elapsed = (SystemClock.elapsedRealtime() - stats.startedAt) / 1000.0
    val context = appContext
    return mapOf(
      "running" to (sessionId != null),
      "elapsedSeconds" to elapsed.roundToLong(),
      "capturedSeconds" to stats.capturedSeconds.roundToLong(),
      "coverage" to if (elapsed > 0) min(1.0, stats.capturedSeconds / elapsed) else 0.0,
      "buffers" to stats.buffers,
      "gaps" to stats.gaps,
      "maxGapMs" to stats.maxGapMs.roundToLong(),
      "stalls" to stats.stalls,
      "interruptions" to stats.interruptions,
      "restarts" to 0,
      "routeChanges" to stats.routeChanges,
      "speechSegments" to stats.speechSegments,
      "staleDropped" to stats.staleDropped,
      "avgDb" to if (stats.levelCount > 0) (stats.levelSum / stats.levelCount).roundToLong() else -160,
      "peakDb" to stats.peakDb.roundToLong(),
      "interrupted" to silenced,
      "appState" to appState,
      "locked" to locked,
      "batteryLevel" to (context?.let { battery(it) } ?: -1.0),
      "batteryState" to (context?.let { batteryState(it) } ?: "unknown"),
      "thermal" to (context?.let { thermal(it) } ?: "unknown"),
      "route" to routeName(record?.routedDevice),
    )
  }

  private fun recordState(state: String, extra: Map<String, Any?>) {
    val body = extra + mapOf("state" to state, "appState" to appState, "locked" to locked)
    log?.write(mapOf("type" to "state") + body)
    send("onState", body)
  }

  private fun send(name: String, body: Map<String, Any?>) {
    listener?.onEvent(name, body + mapOf(
      "sessionId" to (sessionId ?: ""), "generation" to generation, "nativeTime" to System.currentTimeMillis().toDouble()))
  }

  private fun battery(context: Context): Double {
    val bm = context.getSystemService(BatteryManager::class.java)
    return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) / 100.0
  }

  private fun batteryState(context: Context): String =
    if (context.getSystemService(BatteryManager::class.java).isCharging) "charging" else "unplugged"

  private fun thermal(context: Context): String = when (context.getSystemService(PowerManager::class.java).currentThermalStatus) {
    PowerManager.THERMAL_STATUS_NONE -> "nominal"
    PowerManager.THERMAL_STATUS_LIGHT -> "light"
    PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
    PowerManager.THERMAL_STATUS_SEVERE -> "severe"
    PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
    PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
    PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
    else -> "unknown"
  }

  /** Device *type* only; product names can contain a person's name and are never logged. */
  private fun routeName(device: AudioDeviceInfo?): String = when (device?.type) {
    null -> "none"
    AudioDeviceInfo.TYPE_BUILTIN_MIC -> "builtin_mic"
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "bluetooth_sco"
    AudioDeviceInfo.TYPE_BLE_HEADSET -> "ble_headset"
    AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired_headset"
    AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE -> "usb"
    else -> "type_${device.type}"
  }

  private fun environment(context: Context, recorder: AudioRecord): Map<String, Any?> = mapOf(
    "platform" to "android",
    "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
    "osVersion" to Build.VERSION.RELEASE,
    "sdk" to Build.VERSION.SDK_INT,
    "appBuild" to context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode,
    "source" to "VOICE_RECOGNITION",
    "sampleRate" to recorder.sampleRate,
    "route" to routeName(recorder.routedDevice),
  )

  private class Stats {
    val startedAt = SystemClock.elapsedRealtime()
    var lastBufferNanos: Long? = null
    var buffers = 0
    var capturedSeconds = 0.0
    var gaps = 0
    var maxGapMs = 0.0
    var stalls = 0
    var interruptions = 0
    var routeChanges = 0
    var speechSegments = 0
    var staleDropped = 0
    var levelSum = 0.0
    var levelCount = 0
    var peakDb = -160.0
  }

  /** Same energy detector as iOS `Vad`, standing in for #47 command segmentation. */
  private class Vad {
    private var floor = -60.0
    private var inSpeech = false
    private var speechSeconds = 0.0
    private var silenceSeconds = 0.0
    private var peak = -160.0

    fun feed(db: Double, seconds: Double): Pair<Double, Double>? {
      if (db < floor + 6) floor = floor * 0.98 + db * 0.02
      if (db > max(floor + 12, -50.0)) {
        speechSeconds += seconds
        silenceSeconds = 0.0
        peak = max(peak, db)
        if (speechSeconds >= 0.15) inSpeech = true
        return null
      }
      if (inSpeech) {
        silenceSeconds += seconds
        if (silenceSeconds >= 0.4) {
          val segment = speechSeconds to peak
          reset()
          return segment
        }
        return null
      }
      reset()
      return null
    }

    private fun reset() {
      inSpeech = false
      speechSeconds = 0.0
      silenceSeconds = 0.0
      peak = -160.0
    }
  }
}
