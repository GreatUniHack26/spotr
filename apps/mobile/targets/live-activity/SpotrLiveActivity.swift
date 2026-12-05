import ActivityKit
import SwiftUI
import WidgetKit

@available(iOS 16.2, *)
@main
struct SpotrLiveActivity: Widget {
  private let lime = Color(red: 180 / 255, green: 242 / 255, blue: 46 / 255)
  private let voiceURL = URL(string: "spotr://voice")

  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      VStack(alignment: .leading, spacing: 6) {
        HStack {
          Label("Spotr", systemImage: icon(context.state)).foregroundStyle(lime)
          Spacer()
          clock(context.state)
        }
        detail(context.state)
      }
      .padding(14)
      .activityBackgroundTint(.black)
      .activitySystemActionForegroundColor(.white)
      .foregroundStyle(.white)
      .widgetURL(voiceURL)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label("Spotr", systemImage: icon(context.state)).foregroundStyle(lime)
        }
        DynamicIslandExpandedRegion(.trailing) { clock(context.state) }
        DynamicIslandExpandedRegion(.bottom) { detail(context.state) }
      } compactLeading: {
        Image(systemName: icon(context.state)).foregroundStyle(lime)
          .accessibilityLabel(context.state.listening)
      } compactTrailing: {
        clock(context.state).frame(width: 42)
      } minimal: {
        Image(systemName: icon(context.state)).foregroundStyle(lime)
          .accessibilityLabel(context.state.listening)
      }
      .widgetURL(voiceURL)
      .keylineTint(lime)
    }
  }

  private func icon(_ state: WorkoutActivityAttributes.ContentState) -> String {
    state.listening == "Listening" ? "mic.fill" : "dumbbell"
  }

  private func clock(_ state: WorkoutActivityAttributes.ContentState) -> some View {
    Group {
      if let end = state.restEnd, end > state.start {
        Text(timerInterval: state.start...end, countsDown: true)
          .accessibilityLabel("Rest time")
      } else {
        Text(state.start, style: .timer).accessibilityLabel("Workout duration")
      }
    }
    .monospacedDigit()
    .font(.caption.weight(.semibold))
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }

  private func detail(_ state: WorkoutActivityAttributes.ContentState) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(state.exercise).font(.headline).lineLimit(1)
      if let lastSet = state.lastSet {
        Text(lastSet).font(.subheadline.monospacedDigit()).lineLimit(1)
      }
      if let nextExercise = state.nextExercise {
        Text("Next: \(nextExercise)").font(.subheadline).foregroundStyle(lime).lineLimit(2)
      }
      Text("\(state.setCount) \(state.setCount == 1 ? "set" : "sets") · \(state.listening)")
        .font(.caption).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
