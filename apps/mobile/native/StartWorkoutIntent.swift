import AppIntents
internal import SpotrWorkout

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

@available(iOS 16.0, *)
struct SpotrShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartWorkoutIntent(),
      phrases: ["Start a workout with \(.applicationName)"],
      shortTitle: "Start workout",
      systemImageName: "dumbbell"
    )
  }
}
