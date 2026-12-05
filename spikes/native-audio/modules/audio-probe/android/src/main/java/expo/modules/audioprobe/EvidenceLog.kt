package expo.modules.audioprobe

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject
import java.io.File
import java.io.FileWriter
import java.time.Instant

/**
 * Append-only JSON-lines evidence file. Lives in the app-specific external files dir:
 * `adb pull /sdcard/Android/data/<package>/files/audio-probe`.
 */
class EvidenceLog(context: Context, sessionId: String) {
  companion object {
    fun directory(context: Context): File =
      File(context.getExternalFilesDir(null) ?: context.filesDir, "audio-probe").apply { mkdirs() }
  }

  val file: File
  private val writer: FileWriter
  private val started = SystemClock.elapsedRealtime()

  init {
    val stamp = Instant.now().toString().replace(":", "")
    file = File(directory(context), "$stamp-${sessionId.takeLast(8)}.jsonl")
    writer = FileWriter(file, true)
  }

  fun write(entry: Map<String, Any?>) {
    val json = JSONObject()
    entry.forEach { (k, v) -> json.put(k, JSONObject.wrap(v)) }
    json.put("t", Instant.now().toString())
    json.put("mono", (SystemClock.elapsedRealtime() - started) / 1000.0)
    try {
      writer.write(json.toString())
      writer.write("\n")
      writer.flush()
    } catch (_: Exception) {
    }
  }

  fun close() {
    try { writer.close() } catch (_: Exception) {}
  }
}
