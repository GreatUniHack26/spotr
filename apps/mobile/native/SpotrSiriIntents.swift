import AppIntents
internal import Expo
internal import SpotrWorkout
import UIKit

@available(iOS 16.0, *)
@MainActor
private func askSpotr(_ fields: [String: Any]) async -> String {
  await SpotrSiri.run(fields) {
    guard let app = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      app.window == nil else { return nil }
    return app.reactNativeFactory?.rootViewFactory.view(withModuleName: "SpotrBackgroundWorkout")
  }
}

@available(iOS 16.0, *)
struct BeginSiriWorkoutIntent: AppIntent {
  static let title: LocalizedStringResource = "Begin workout"
  static let description = IntentDescription("Starts a Spotr workout without turning on Spotr's microphone.")
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "start"])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct LogSetIntent: AppIntent {
  static let title: LocalizedStringResource = "Log set"
  static let description = IntentDescription("Logs one set in your current Spotr workout.")
  static let openAppWhenRun = false

  @Parameter(title: "Weight", description: "Weight lifted, in your Spotr unit. Say zero for bodyweight.",
    requestValueDialog: IntentDialog("What weight?"))
  var weight: Double

  @Parameter(title: "Reps", description: "Repetitions completed, from 1 to 100.",
    requestValueDialog: IntentDialog("How many reps?"))
  var reps: Int

  static var parameterSummary: some ParameterSummary {
    Summary("Log \(\.$weight) for \(\.$reps) reps")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard weight.isFinite else { return .result(dialog: "That weight doesn't look right.") }
    let reply = await askSpotr(["kind": "log", "weight": weight, "reps": reps])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct RepeatSetIntent: AppIntent {
  static let title: LocalizedStringResource = "Same again"
  static let description = IntentDescription("Logs your last Spotr set again.")
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "same"])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct UndoSetIntent: AppIntent {
  static let title: LocalizedStringResource = "Undo last set"
  static let description = IntentDescription("Removes the last set you logged in Spotr.")
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "undo"])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct SwitchExerciseIntent: AppIntent {
  static let title: LocalizedStringResource = "Switch exercise"
  static let description = IntentDescription("Starts an exercise in your current Spotr workout.")
  static let openAppWhenRun = false

  @Parameter(title: "Exercise", description: "The exercise name, like bench press or squat.",
    requestValueDialog: IntentDialog("Which exercise?"))
  var exercise: String

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "exercise", "name": exercise])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct WorkoutStatusIntent: AppIntent {
  static let title: LocalizedStringResource = "Workout status"
  static let description = IntentDescription("Tells you your current exercise, sets, rest and what's next in Spotr.")
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "status"])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct FinishWorkoutIntent: AppIntent {
  static let title: LocalizedStringResource = "Finish workout"
  static let description = IntentDescription("Finishes your current Spotr workout after you confirm.")
  static let openAppWhenRun = false

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try await requestConfirmation(result: .result(dialog: "Finish your Spotr workout?"))
    let reply = await askSpotr(["kind": "finish"])
    return .result(dialog: "\(reply)")
  }
}

@available(iOS 16.0, *)
struct AskCoachIntent: AppIntent {
  static let title: LocalizedStringResource = "Ask coach"
  static let description = IntentDescription("Asks the Spotr coach about your current workout.")
  static let openAppWhenRun = false

  @Parameter(title: "Question", description: "What you want to ask the coach.",
    requestValueDialog: IntentDialog("What do you want to ask your coach?"))
  var question: String

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let reply = await askSpotr(["kind": "coach", "question": question])
    return .result(dialog: "\(reply)")
  }
}
