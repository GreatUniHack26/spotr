import ActivityKit
import Foundation

@available(iOS 16.2, *)
struct WorkoutActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var exercise: String
    var nextExercise: String?
    var lastSet: String?
    var setCount: Int
    var listening: String
    var start: Date
    var restEnd: Date?
  }

  var workoutID: String
}
