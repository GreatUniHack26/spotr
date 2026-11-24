package expo.modules.audioprobe

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.IBinder

/**
 * Microphone foreground service. It owns no capture logic; it keeps the process eligible
 * to record while backgrounded/locked and exposes truthful Pause/End controls.
 *
 * START_NOT_STICKY: if the OS or user kills the service, capture is NOT silently
 * restarted. The next app launch must show that listening stopped.
 */
class AudioProbeService : Service() {
  companion object {
    const val ACTION_START = "expo.modules.audioprobe.START"
    const val ACTION_STOP = "expo.modules.audioprobe.STOP"
    const val EXTRA_SESSION = "sessionId"
    const val EXTRA_REASON = "reason"
    private const val CHANNEL_ID = "audio_probe"
    private const val NOTIFICATION_ID = 6501
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START -> {
        val sessionId = intent.getStringExtra(EXTRA_SESSION)
        if (sessionId == null) {
          stopSelf()
          return START_NOT_STICKY
        }
        // startForeground must happen promptly after startForegroundService.
        startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        if (!ProbeEngine.start(applicationContext, sessionId)) {
          stopForeground(STOP_FOREGROUND_REMOVE)
          stopSelf()
        }
      }
      ACTION_STOP -> {
        ProbeEngine.stop(null, intent.getStringExtra(EXTRA_REASON) ?: "notification")
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
      else -> stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    ProbeEngine.stop(null, "service_destroyed")
    super.onDestroy()
  }

  private fun buildNotification(): Notification {
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Workout listening", NotificationManager.IMPORTANCE_LOW)
    )
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val content = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    fun stopAction(reason: String, title: String, code: Int): Notification.Action {
      val intent = Intent(this, AudioProbeService::class.java).setAction(ACTION_STOP).putExtra(EXTRA_REASON, reason)
      val pending = PendingIntent.getService(this, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      return Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_pause), title, pending).build()
    }
    return Notification.Builder(this, CHANNEL_ID)
      .setContentTitle("Spotr is listening for workout commands")
      .setContentText("Audio spike: level only, nothing is saved.")
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(content)
      .addAction(stopAction("notification_pause", "Pause", 1))
      .addAction(stopAction("notification_end", "End", 2))
      .build()
  }
}
