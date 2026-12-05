import AppIntents
internal import SpotrWorkout
#if SPOTR_WIDGET_ENABLED
import AVFAudio
internal import Expo
import Speech
import UIKit
#endif

@available(iOS 16.0, *)
struct StartWorkoutIntent: AppIntent {
  static let title: LocalizedStringResource = "Start workout"
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    SpotrWorkoutRequest.enqueue()
    return .result()
  }
}

#if SPOTR_WIDGET_ENABLED
@available(iOS 18.0, *)
struct StartWorkoutRecordingIntent: AudioRecordingIntent, LiveActivityIntent {
  static let title: LocalizedStringResource = "Start workout"
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult {
    guard AVAudioApplication.shared.recordPermission == .granted else {
      throw StartFailure.microphonePermission
    }
    // Wake listening uses on-device speech recognition, which needs its own permission.
    guard SFSpeechRecognizer.authorizationStatus() == .authorized else {
      throw StartFailure.speechPermission
    }
    try await SpotrBackgroundStart.run {
      guard let app = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
        app.window == nil else { return nil }
      return app.reactNativeFactory?.rootViewFactory.view(withModuleName: "SpotrBackgroundWorkout")
    }
    return .result()
  }

  private enum StartFailure: LocalizedError {
    case microphonePermission
    case speechPermission

    var errorDescription: String? {
      switch self {
      case .microphonePermission: "Open Spotr and allow microphone access before starting a workout with Siri."
      case .speechPermission: "Open Spotr and allow speech recognition before starting a workout with Siri."
      }
    }
  }
}
#endif

/// "Hey Siri, start a Spotr workout" and close variants. Every phrase must contain the app
/// name. Siri usually hears "Spotr" as "spotter"; app.json maps that back to the app with
/// CFBundleSpokenName and INAlternativeAppNames.
// Siri reads these phrases at build time, so each provider must be one fixed list: no
// `if #available` or other runtime branches, or the build registers no phrases at all.
// The choice between the two intents is made at compile time instead.
#if SPOTR_WIDGET_ENABLED
@available(iOS 18.0, *)
struct SpotrShortcuts: AppShortcutsProvider {
  @AppShortcutsBuilder static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartWorkoutRecordingIntent(),
      phrases: [
        "Start a \(.applicationName) workout",
        "Start a workout with \(.applicationName)",
        "Start a workout in \(.applicationName)",
        "Start my \(.applicationName) workout",
        "\(.applicationName), start a workout",
        "\(.applicationName) start workout",
      ],
      shortTitle: "Start workout",
      systemImageName: "dumbbell"
    )
  }
}
#else
@available(iOS 16.0, *)
struct SpotrShortcuts: AppShortcutsProvider {
  @AppShortcutsBuilder static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartWorkoutIntent(),
      phrases: [
        "Start a \(.applicationName) workout",
        "Start a workout with \(.applicationName)",
        "Start a workout in \(.applicationName)",
        "Start my \(.applicationName) workout",
        "\(.applicationName), start a workout",
        "\(.applicationName) start workout",
      ],
      shortTitle: "Start workout",
      systemImageName: "dumbbell"
    )
  }
}
#endif
