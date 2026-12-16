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
      return [
      AppShortcut(
        intent: StartWorkoutRecordingIntent(),
        phrases: ["Start a workout with \(.applicationName)"],
        shortTitle: "Start workout",
        systemImageName: "dumbbell"
      ),
      AppShortcut(
        intent: BeginSiriWorkoutIntent(),
        phrases: ["Begin my workout in \(.applicationName)", "Start a Siri workout in \(.applicationName)"],
        shortTitle: "Begin workout",
        systemImageName: "figure.strengthtraining.traditional"
      ),
      AppShortcut(
        intent: LogSetIntent(),
        phrases: ["Log a set in \(.applicationName)", "Log my set in \(.applicationName)", "Add a set in \(.applicationName)"],
        shortTitle: "Log set",
        systemImageName: "plus.circle"
      ),
      AppShortcut(
        intent: RepeatSetIntent(),
        phrases: ["Same again in \(.applicationName)", "Repeat my last set in \(.applicationName)"],
        shortTitle: "Same again",
        systemImageName: "arrow.clockwise"
      ),
      AppShortcut(
        intent: UndoSetIntent(),
        phrases: ["Undo my last set in \(.applicationName)", "Undo in \(.applicationName)"],
        shortTitle: "Undo last set",
        systemImageName: "arrow.uturn.backward"
      ),
      AppShortcut(
        intent: SwitchExerciseIntent(),
        phrases: ["Switch exercise in \(.applicationName)", "Change exercise in \(.applicationName)"],
        shortTitle: "Switch exercise",
        systemImageName: "arrow.left.arrow.right"
      ),
      AppShortcut(
        intent: WorkoutStatusIntent(),
        phrases: ["What's next in \(.applicationName)", "Workout status in \(.applicationName)"],
        shortTitle: "Workout status",
        systemImageName: "list.bullet"
      ),
      AppShortcut(
        intent: FinishWorkoutIntent(),
        phrases: ["Finish my workout in \(.applicationName)", "End my workout in \(.applicationName)"],
        shortTitle: "Finish workout",
        systemImageName: "flag.checkered"
      ),
      AppShortcut(
        intent: AskCoachIntent(),
        phrases: ["Ask my coach in \(.applicationName)", "Ask the \(.applicationName) coach"],
        shortTitle: "Ask coach",
        systemImageName: "bubble.left"
      ),
      ]
    }
    #endif
    return [
      AppShortcut(
        intent: StartWorkoutIntent(),
        phrases: ["Start a workout with \(.applicationName)"],
        shortTitle: "Start workout",
        systemImageName: "dumbbell"
      ),
      AppShortcut(
        intent: BeginSiriWorkoutIntent(),
        phrases: ["Begin my workout in \(.applicationName)", "Start a Siri workout in \(.applicationName)"],
        shortTitle: "Begin workout",
        systemImageName: "figure.strengthtraining.traditional"
      ),
      AppShortcut(
        intent: LogSetIntent(),
        phrases: ["Log a set in \(.applicationName)", "Log my set in \(.applicationName)", "Add a set in \(.applicationName)"],
        shortTitle: "Log set",
        systemImageName: "plus.circle"
      ),
      AppShortcut(
        intent: RepeatSetIntent(),
        phrases: ["Same again in \(.applicationName)", "Repeat my last set in \(.applicationName)"],
        shortTitle: "Same again",
        systemImageName: "arrow.clockwise"
      ),
      AppShortcut(
        intent: UndoSetIntent(),
        phrases: ["Undo my last set in \(.applicationName)", "Undo in \(.applicationName)"],
        shortTitle: "Undo last set",
        systemImageName: "arrow.uturn.backward"
      ),
      AppShortcut(
        intent: SwitchExerciseIntent(),
        phrases: ["Switch exercise in \(.applicationName)", "Change exercise in \(.applicationName)"],
        shortTitle: "Switch exercise",
        systemImageName: "arrow.left.arrow.right"
      ),
      AppShortcut(
        intent: WorkoutStatusIntent(),
        phrases: ["What's next in \(.applicationName)", "Workout status in \(.applicationName)"],
        shortTitle: "Workout status",
        systemImageName: "list.bullet"
      ),
      AppShortcut(
        intent: FinishWorkoutIntent(),
        phrases: ["Finish my workout in \(.applicationName)", "End my workout in \(.applicationName)"],
        shortTitle: "Finish workout",
        systemImageName: "flag.checkered"
      ),
      AppShortcut(
        intent: AskCoachIntent(),
        phrases: ["Ask my coach in \(.applicationName)", "Ask the \(.applicationName) coach"],
        shortTitle: "Ask coach",
        systemImageName: "bubble.left"
      ),
    ]
  }
}
