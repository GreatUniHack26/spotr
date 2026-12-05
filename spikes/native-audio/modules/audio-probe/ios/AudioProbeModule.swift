import AVFoundation
import ExpoModulesCore

/// JS bridge for the MVP-065 audio probe. All capture state lives in `AudioProbe`.
public class AudioProbeModule: Module {
  private let probe = AudioProbe()

  public func definition() -> ModuleDefinition {
    Name("AudioProbe")

    Events("onState", "onStats", "onSpeech")

    OnCreate {
      self.probe.emit = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    OnDestroy {
      _ = self.probe.stop(sessionId: nil, reason: "module_destroyed")
    }

    AsyncFunction("getMicrophonePermission") { () -> String in
      AudioProbe.permissionString()
    }

    AsyncFunction("requestMicrophonePermission") { (promise: Promise) in
      AVAudioApplication.requestRecordPermission { _ in
        promise.resolve(AudioProbe.permissionString())
      }
    }

    AsyncFunction("start") { (sessionId: String) -> [String: Any] in
      try self.probe.start(sessionId: sessionId)
    }

    AsyncFunction("stop") { (sessionId: String, reason: String) -> [String: Any] in
      self.probe.stop(sessionId: sessionId, reason: reason)
    }

    AsyncFunction("snapshot") { () -> [String: Any] in
      self.probe.snapshot()
    }

    AsyncFunction("injectLateCallback") { (sessionId: String, delayMs: Int) in
      self.probe.injectLateCallback(sessionId: sessionId, delayMs: delayMs)
    }

    AsyncFunction("logDirectory") { () -> String in
      EvidenceLog.directory().path
    }
  }
}
