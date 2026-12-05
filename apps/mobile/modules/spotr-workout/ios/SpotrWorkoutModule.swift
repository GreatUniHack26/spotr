import ActivityKit
import AVFAudio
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
  @Field var nextExercise: String?
  @Field var lastSet: String?
  @Field var setCount: Int = 0
  @Field var listening: String = ""
  @Field var startedAt: Double = 0
  @Field var restEndsAt: Double?

  @available(iOS 16.2, *)
  var content: ActivityContent<WorkoutActivityAttributes.ContentState> {
    ActivityContent(state: WorkoutActivityAttributes.ContentState(exercise: exercise, nextExercise: nextExercise, lastSet: lastSet,
      setCount: setCount, listening: listening, start: Date(timeIntervalSince1970: startedAt / 1_000),
      restEnd: restEndsAt.map { Date(timeIntervalSince1970: $0 / 1_000) }), staleDate: nil)
  }
}

@MainActor
public enum SpotrBackgroundStart {
  static let notification = Notification.Name("SpotrBackgroundStart")
  private static var current: Request?
  private static var headlessRoot: UIView?

  private final class Request {
    let id = UUID().uuidString
    var delivered = false
    var data: WorkoutActivityData?
    var approved = false
    var succeeded: Bool?
  }

  public static func run(makeRoot: () -> UIView?) async throws {
    guard #available(iOS 18.0, *),
      Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true,
      ActivityAuthorizationInfo().areActivitiesEnabled else { throw Failure.liveActivityUnavailable }
    guard current == nil else { throw Failure.alreadyStarting }
    let request = Request()
    current = request
    defer { if current === request { current = nil } }
    if headlessRoot == nil { headlessRoot = makeRoot() }
    NotificationCenter.default.post(name: notification, object: nil)

    let deadline = ContinuousClock.now + .seconds(12)
    while request.data == nil && request.succeeded == nil && ContinuousClock.now < deadline {
      try await Task.sleep(for: .milliseconds(50))
    }
    guard let data = request.data, request.succeeded == nil else { throw Failure.notReady }
    var created: Activity<WorkoutActivityAttributes>?
    if !Activity<WorkoutActivityAttributes>.activities.contains(where: { $0.attributes.workoutID == data.workoutId }) {
      created = try Activity.request(attributes: WorkoutActivityAttributes(workoutID: data.workoutId), content: data.content)
    }
    request.approved = true
    do {
      let recordingDeadline = ContinuousClock.now + .seconds(8)
      while request.succeeded == nil && ContinuousClock.now < recordingDeadline {
        try await Task.sleep(for: .milliseconds(50))
      }
      guard request.succeeded == true else { throw Failure.notReady }
    } catch {
      current = nil
      await created?.end(nil, dismissalPolicy: .immediate)
      throw error
    }
  }

  static var hasHeadlessRoot: Bool { headlessRoot != nil }
  static var isStarting: Bool { current != nil }

  static func take() -> String? {
    guard let request = current, !request.delivered else { return nil }
    request.delivered = true
    return request.id
  }

  static func prepare(id: String, data: WorkoutActivityData) async throws -> Bool {
    guard let request = current, request.id == id else { return false }
    request.data = data
    while current === request && !request.approved {
      try await Task.sleep(for: .milliseconds(50))
    }
    return current === request && request.approved
  }

  static func complete(id: String, succeeded: Bool) -> Bool {
    guard let request = current, request.id == id else { return false }
    request.succeeded = succeeded
    return true
  }

  private enum Failure: LocalizedError {
    case liveActivityUnavailable, alreadyStarting, notReady

    var errorDescription: String? {
      switch self {
      case .liveActivityUnavailable: "Turn on Spotr Live Activities to start recording from Siri."
      case .alreadyStarting: "Spotr is already starting a workout."
      case .notReady: "Open Spotr and check microphone access and on-device speech support."
      }
    }
  }
}

public final class SpotrWorkoutModule: Module {
  private var shortcutObserver: NSObjectProtocol?
  private var backgroundObserver: NSObjectProtocol?
  private var audioObservers: [NSObjectProtocol] = []
  private var activityUpdate: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("SpotrWorkout")
    Events("onStartWorkoutIntent", "onBackgroundWorkoutIntent", "onAudioPlaybackInterrupted")

    OnStartObserving {
      self.shortcutObserver = NotificationCenter.default.addObserver(forName: SpotrWorkoutRequest.notification,
        object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onStartWorkoutIntent")
      }
      self.backgroundObserver = NotificationCenter.default.addObserver(forName: SpotrBackgroundStart.notification,
        object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onBackgroundWorkoutIntent")
      }
      let center = NotificationCenter.default
      let session = AVAudioSession.sharedInstance()
      self.audioObservers = [
        center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
          guard note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
          self?.sendEvent("onAudioPlaybackInterrupted")
        },
        center.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: .main) { [weak self] note in
          guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
            let reason = AVAudioSession.RouteChangeReason(rawValue: raw) else { return }
          switch reason {
          case .newDeviceAvailable, .oldDeviceUnavailable, .noSuitableRouteForCategory, .routeConfigurationChange:
            self?.sendEvent("onAudioPlaybackInterrupted")
          default: break
          }
        },
        center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: .main) { [weak self] _ in
          self?.sendEvent("onAudioPlaybackInterrupted")
        },
      ]
    }
    OnStopObserving {
      if let observer = self.shortcutObserver { NotificationCenter.default.removeObserver(observer) }
      self.shortcutObserver = nil
      if let observer = self.backgroundObserver { NotificationCenter.default.removeObserver(observer) }
      self.backgroundObserver = nil
      for observer in self.audioObservers { NotificationCenter.default.removeObserver(observer) }
      self.audioObservers.removeAll()
    }
    AsyncFunction("consumeStartWorkoutIntent") { @MainActor in
      SpotrWorkoutRequest.take()
    }.runOnQueue(.main)
    AsyncFunction("hasHeadlessWorkoutRoot") { @MainActor in
      SpotrBackgroundStart.hasHeadlessRoot
    }.runOnQueue(.main)
    AsyncFunction("allowRecordingHaptics") {
      try AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
    }.runOnQueue(.main)
    AsyncFunction("consumeBackgroundWorkoutIntent") { @MainActor in
      SpotrBackgroundStart.take()
    }.runOnQueue(.main)
    AsyncFunction("prepareBackgroundWorkout") { (id: String, data: WorkoutActivityData) async throws -> Bool in
      try await SpotrBackgroundStart.prepare(id: id, data: data)
    }
    AsyncFunction("completeBackgroundWorkout") { (id: String, succeeded: Bool) async -> Bool in
      await SpotrBackgroundStart.complete(id: id, succeeded: succeeded)
    }

    AsyncFunction("syncLiveActivity") { (data: WorkoutActivityData?) in
      guard #available(iOS 16.2, *),
        Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true else { return }
      let previous = self.activityUpdate
      self.activityUpdate = Task { @MainActor in
        await previous?.value
        let active = Activity<WorkoutActivityAttributes>.activities
        guard let data else {
          guard !SpotrBackgroundStart.isStarting else { return }
          for activity in active { await activity.end(nil, dismissalPolicy: .immediate) }
          return
        }
        let content = data.content
        var current: Activity<WorkoutActivityAttributes>?
        for activity in active {
          if activity.attributes.workoutID == data.workoutId && current == nil {
            current = activity
          } else {
            await activity.end(nil, dismissalPolicy: .immediate)
          }
        }
        if let current {
          if current.content.state != content.state { await current.update(content) }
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
