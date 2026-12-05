import ActivityKit
import ExpoModulesCore
import UIKit

public enum SpotrWorkoutRequest {
  static let pendingKey = "SpotrStartWorkoutRequest"
  static let notification = Notification.Name(pendingKey)

  @MainActor
  public static func enqueue() {
    UserDefaults.standard.set(Date(), forKey: pendingKey)
    NotificationCenter.default.post(name: notification, object: nil)
  }

  @MainActor
  static func take() -> Bool {
    let date = UserDefaults.standard.object(forKey: pendingKey) as? Date
    UserDefaults.standard.removeObject(forKey: pendingKey)
    return date.map { abs($0.timeIntervalSinceNow) < 120 } ?? false
  }
}

struct WorkoutActivityData: Record {
  @Field var workoutId: String = ""
  @Field var exercise: String = ""
  @Field var lastSet: String?
  @Field var setCount: Int = 0
  @Field var listening: String = ""
  @Field var startedAt: Double = 0
  @Field var restEndsAt: Double?
}

public final class SpotrWorkoutModule: Module {
  private var shortcutObserver: NSObjectProtocol?
  private var activityUpdate: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("SpotrWorkout")
    Events("onStartWorkoutIntent")

    OnStartObserving {
      self.shortcutObserver = NotificationCenter.default.addObserver(forName: SpotrWorkoutRequest.notification,
        object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onStartWorkoutIntent")
      }
    }
    OnStopObserving {
      if let observer = self.shortcutObserver { NotificationCenter.default.removeObserver(observer) }
      self.shortcutObserver = nil
    }
    AsyncFunction("consumeStartWorkoutIntent") { @MainActor in
      SpotrWorkoutRequest.take()
    }.runOnQueue(.main)

    AsyncFunction("syncLiveActivity") { (data: WorkoutActivityData?) in
      guard #available(iOS 16.2, *),
        Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true else { return }
      let previous = self.activityUpdate
      self.activityUpdate = Task { @MainActor in
        await previous?.value
        let active = Activity<WorkoutActivityAttributes>.activities
        guard let data else {
          for activity in active { await activity.end(nil, dismissalPolicy: .immediate) }
          return
        }
        let state = WorkoutActivityAttributes.ContentState(exercise: data.exercise, lastSet: data.lastSet,
          setCount: data.setCount, listening: data.listening, start: Date(timeIntervalSince1970: data.startedAt / 1_000),
          restEnd: data.restEndsAt.map { Date(timeIntervalSince1970: $0 / 1_000) })
        let content = ActivityContent(state: state, staleDate: nil)
        var current: Activity<WorkoutActivityAttributes>?
        for activity in active {
          if activity.attributes.workoutID == data.workoutId && current == nil {
            current = activity
          } else {
            await activity.end(nil, dismissalPolicy: .immediate)
          }
        }
        if let current {
          if current.content.state != state { await current.update(content) }
        } else if ActivityAuthorizationInfo().areActivitiesEnabled, UIApplication.shared.applicationState == .active {
          do {
            _ = try Activity.request(attributes: WorkoutActivityAttributes(workoutID: data.workoutId), content: content)
          } catch {
            NSLog("Spotr Live Activity could not start: %@", error.localizedDescription)
          }
        }
      }
    }.runOnQueue(.main)
  }
}
