import AppIntents
internal import SpotrWorkout
#if SPOTR_WIDGET_ENABLED
import AVFAudio
internal import Expo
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
    try await SpotrBackgroundStart.run {
      guard let app = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
        app.window == nil else { return nil }
      return app.reactNativeFactory?.rootViewFactory.view(withModuleName: "SpotrBackgroundWorkout")
    }
    return .result()
  }

  private enum StartFailure: LocalizedError {
    case microphonePermission

    var errorDescription: String? { "Open Spotr and allow microphone access before starting a workout with Siri." }
  }
}
#endif

@available(iOS 16.0, *)
struct SpotrShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    #if SPOTR_WIDGET_ENABLED
    if #available(iOS 18.0, *) {
      return [AppShortcut(
        intent: StartWorkoutRecordingIntent(),
        phrases: ["Start a workout with \(.applicationName)"],
        shortTitle: "Start workout",
        systemImageName: "dumbbell"
      )]
    }
    #endif
    return [AppShortcut(
      intent: StartWorkoutIntent(),
      phrases: ["Start a workout with \(.applicationName)"],
      shortTitle: "Start workout",
      systemImageName: "dumbbell"
    )]
  }
}
