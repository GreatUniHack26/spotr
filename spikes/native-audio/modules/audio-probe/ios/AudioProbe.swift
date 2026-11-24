import Accelerate
import AVFoundation
import UIKit

enum ProbeError: Error, CustomStringConvertible {
  case permission
  case noInput

  var description: String {
    switch self {
    case .permission: return "Microphone permission is not granted"
    case .noInput: return "No audio input is available"
    }
  }
}

/// Level-only microphone capture used to prove workout-long background/locked capture.
///
/// Privacy: audio buffers are reduced to an RMS level on the audio thread and discarded.
/// Nothing but timings, levels and lifecycle facts reaches the evidence log or JS.
/// Every buffer and delayed callback carries the session `generation` it was created
/// for; anything arriving after stop/restart is counted as stale and dropped.
final class AudioProbe {
  var emit: ((String, [String: Any]) -> Void)?

  private let queue = DispatchQueue(label: "com.avalanchetech.spotr.audioprobe")
  private var engine: AVAudioEngine?
  private var sessionId: String?
  private var generation = 0
  private var stats = Stats()
  private var vad = Vad()
  private var log: EvidenceLog?
  private var timer: DispatchSourceTimer?
  private var observers: [NSObjectProtocol] = []
  private var interrupted = false
  private var stalled = false
  private var appState = "active"
  private var protectedDataAvailable = true
  private var batteryLevel: Float = -1
  private var batteryState = "unknown"

  // MARK: Public API (called from Expo's async queue, never the main thread)

  static func permissionString() -> String {
    switch AVAudioApplication.shared.recordPermission {
    case .granted: return "granted"
    case .denied: return "denied"
    default: return "undetermined"
    }
  }

  func start(sessionId: String) throws -> [String: Any] {
    try queue.sync {
      if self.sessionId != nil {
        _ = stopLocked(reason: "replaced_by_new_session")
      }
      guard AVAudioApplication.shared.recordPermission == .granted else { throw ProbeError.permission }
      try configureSession()
      generation += 1
      self.sessionId = sessionId
      stats = Stats()
      vad = Vad()
      interrupted = false
      stalled = false
      log = EvidenceLog(sessionId: sessionId)
      log?.write(["type": "header"].merging(Self.environment()) { a, _ in a })
      do {
        try startEngine(generation: generation)
      } catch {
        _ = stopLocked(reason: "engine_start_failed")
        throw error
      }
      addObservers()
      startTimer()
      recordState("started", ["route": Self.inputRoute()])
      return ["sessionId": sessionId, "generation": generation, "logFile": log?.url.lastPathComponent ?? ""]
    }
  }

  func stop(sessionId: String?, reason: String) -> [String: Any] {
    queue.sync {
      if let sessionId, sessionId != self.sessionId {
        stats.staleDropped += 1
        return ["ignored": true, "reason": "not_active_session"]
      }
      guard self.sessionId != nil else { return ["ignored": true, "reason": "not_running"] }
      return stopLocked(reason: reason)
    }
  }

  func snapshot() -> [String: Any] {
    queue.sync { statsPayload() }
  }

  /// Schedules a callback bound to the generation current *now*, to prove that a late
  /// result arriving after pause/end/logout is dropped rather than delivered.
  func injectLateCallback(sessionId: String, delayMs: Int) {
    queue.async {
      let gen = sessionId == self.sessionId ? self.generation : -1
      self.queue.asyncAfter(deadline: .now() + .milliseconds(max(0, delayMs))) {
        guard gen == self.generation, self.sessionId != nil else {
          self.stats.staleDropped += 1
          self.recordState("late_callback_dropped", ["delayMs": delayMs])
          return
        }
        self.send("onSpeech", ["synthetic": true, "durationMs": 0, "peakDb": 0])
      }
    }
  }

  // MARK: Session and engine

  private func configureSession() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default,
                            options: [.mixWithOthers, .allowBluetoothHFP, .defaultToSpeaker])
    try session.setActive(true)
  }

  private func startEngine(generation gen: Int) throws {
    tearDownEngine()
    let engine = AVAudioEngine()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw ProbeError.noInput }
    let sampleRate = format.sampleRate
    input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
      guard let self, let channel = buffer.floatChannelData?[0] else { return }
      let frames = Int(buffer.frameLength)
      var meanSquare: Float = 0
      if frames > 0 { vDSP_measqv(channel, 1, &meanSquare, vDSP_Length(frames)) }
      let host = CACurrentMediaTime()
      self.queue.async {
        self.ingest(generation: gen, frames: frames, rms: sqrt(meanSquare), host: host, sampleRate: sampleRate)
      }
    }
    engine.prepare()
    try engine.start()
    self.engine = engine
    stats.lastBufferHost = nil
    observeEngine(engine, generation: gen)
  }

  private func tearDownEngine() {
    guard let engine else { return }
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    self.engine = nil
  }

  private func restartEngine(reason: String) {
    let gen = generation
    do {
      try configureSession()
      try startEngine(generation: gen)
      stats.restarts += 1
      interrupted = false
      recordState("capture_restarted", ["reason": reason, "route": Self.inputRoute()])
    } catch {
      interrupted = true
      recordState("capture_restart_failed", ["reason": reason, "error": "\(error)"])
    }
  }

  private func stopLocked(reason: String) -> [String: Any] {
    tearDownEngine()
    timer?.cancel()
    timer = nil
    removeObservers()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    let summary = statsPayload()
    recordState("stopped", ["reason": reason, "summary": summary])
    log?.close()
    log = nil
    sessionId = nil
    generation += 1  // invalidates every in-flight buffer and delayed callback
    return summary
  }

  // MARK: Buffers

  private func ingest(generation gen: Int, frames: Int, rms: Float, host: CFTimeInterval, sampleRate: Double) {
    guard gen == generation, sessionId != nil else {
      stats.staleDropped += 1
      return
    }
    let seconds = Double(frames) / sampleRate
    if let last = stats.lastBufferHost {
      let delta = host - last
      if delta > seconds * 2 + 0.25 {
        let gapMs = (delta - seconds) * 1000
        stats.gaps += 1
        stats.maxGapMs = max(stats.maxGapMs, gapMs)
        log?.write(["type": "gap", "gapMs": gapMs.rounded(), "interrupted": interrupted, "appState": appState])
      }
    }
    if stalled {
      stalled = false
      recordState("stall_recovered", [:])
    }
    stats.lastBufferHost = host
    stats.buffers += 1
    stats.frames += frames
    stats.capturedSeconds += seconds
    let db = Double(20 * log10(max(rms, 1e-9)))
    stats.levelSum += db
    stats.levelCount += 1
    stats.peakDb = max(stats.peakDb, db)
    if let segment = vad.feed(db: db, seconds: seconds) {
      stats.speechSegments += 1
      send("onSpeech", ["synthetic": false, "durationMs": (segment.duration * 1000).rounded(),
                        "peakDb": segment.peakDb.rounded(), "appState": appState,
                        "locked": !protectedDataAvailable])
    }
  }

  // MARK: Observers

  private func addObservers() {
    let center = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    func on(_ name: Notification.Name, _ object: Any? = nil, _ handler: @escaping (Notification) -> Void) {
      observers.append(center.addObserver(forName: name, object: object, queue: nil) { note in
        self.queue.async { if self.sessionId != nil { handler(note) } }
      })
    }
    on(AVAudioSession.interruptionNotification, session) { note in
      let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
      if raw == AVAudioSession.InterruptionType.began.rawValue {
        self.interrupted = true
        self.stats.interruptions += 1
        self.recordState("interrupted", [:])
      } else {
        let opts = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
        if AVAudioSession.InterruptionOptions(rawValue: opts).contains(.shouldResume) {
          self.restartEngine(reason: "interruption_ended")
        } else {
          self.recordState("interruption_ended_needs_user", [:])
        }
      }
    }
    on(AVAudioSession.routeChangeNotification, session) { note in
      self.stats.routeChanges += 1
      let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
      self.recordState("route_changed", ["reason": reason, "route": Self.inputRoute()])
    }
    on(AVAudioSession.mediaServicesWereResetNotification, session) { _ in
      self.restartEngine(reason: "media_services_reset")
    }
    on(UIApplication.didEnterBackgroundNotification) { _ in self.appEvent("background") }
    on(UIApplication.willEnterForegroundNotification) { _ in self.appEvent("foreground") }
    on(UIApplication.didBecomeActiveNotification) { _ in self.appEvent("active") }
    on(UIApplication.protectedDataWillBecomeUnavailableNotification) { _ in
      self.protectedDataAvailable = false
      self.recordState("device_locked", [:])
    }
    on(UIApplication.protectedDataDidBecomeAvailableNotification) { _ in
      self.protectedDataAvailable = true
      self.recordState("device_unlocked", [:])
    }
    on(ProcessInfo.thermalStateDidChangeNotification) { _ in
      self.recordState("thermal_changed", ["thermal": Self.thermalString()])
    }
    on(UIDevice.batteryLevelDidChangeNotification) { _ in self.refreshBattery() }
    on(UIDevice.batteryStateDidChangeNotification) { _ in self.refreshBattery() }
    DispatchQueue.main.async {
      UIDevice.current.isBatteryMonitoringEnabled = true
      self.refreshBattery()
    }
  }

  private func observeEngine(_ engine: AVAudioEngine, generation gen: Int) {
    observers.append(NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { _ in
      self.queue.async {
        guard gen == self.generation, self.sessionId != nil else { return }
        self.restartEngine(reason: "engine_configuration_change")
      }
    })
  }

  private func removeObservers() {
    observers.forEach(NotificationCenter.default.removeObserver)
    observers.removeAll()
  }

  private func appEvent(_ state: String) {
    appState = state
    recordState("app_\(state)", [:])
  }

  private func refreshBattery() {
    DispatchQueue.main.async {
      let level = UIDevice.current.batteryLevel
      let state: String
      switch UIDevice.current.batteryState {
      case .unplugged: state = "unplugged"
      case .charging: state = "charging"
      case .full: state = "full"
      default: state = "unknown"
      }
      self.queue.async {
        self.batteryLevel = level
        self.batteryState = state
      }
    }
  }

  // MARK: Timer, payloads and logging

  private func startTimer() {
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + 5, repeating: 5)
    timer.setEventHandler { [weak self] in self?.tick() }
    timer.resume()
    self.timer = timer
  }

  private func tick() {
    guard sessionId != nil else { return }
    if !interrupted, !stalled, let last = stats.lastBufferHost, CACurrentMediaTime() - last > 2 {
      stalled = true
      stats.stalls += 1
      recordState("stalled", ["silentForMs": ((CACurrentMediaTime() - last) * 1000).rounded()])
    }
    let payload = statsPayload()
    log?.write(["type": "stats"].merging(payload) { a, _ in a })
    send("onStats", payload)
  }

  private func statsPayload() -> [String: Any] {
    let elapsed = Date().timeIntervalSince(stats.startedAt)
    return [
      "running": sessionId != nil,
      "elapsedSeconds": elapsed.rounded(),
      "capturedSeconds": stats.capturedSeconds.rounded(),
      "coverage": elapsed > 0 ? min(1, stats.capturedSeconds / elapsed) : 0,
      "buffers": stats.buffers,
      "gaps": stats.gaps,
      "maxGapMs": stats.maxGapMs.rounded(),
      "stalls": stats.stalls,
      "interruptions": stats.interruptions,
      "restarts": stats.restarts,
      "routeChanges": stats.routeChanges,
      "speechSegments": stats.speechSegments,
      "staleDropped": stats.staleDropped,
      "avgDb": stats.levelCount > 0 ? (stats.levelSum / Double(stats.levelCount)).rounded() : -160,
      "peakDb": stats.peakDb.rounded(),
      "interrupted": interrupted,
      "appState": appState,
      "locked": !protectedDataAvailable,
      "batteryLevel": batteryLevel,
      "batteryState": batteryState,
      "thermal": Self.thermalString(),
      "route": Self.inputRoute(),
    ]
  }

  private func recordState(_ state: String, _ extra: [String: Any]) {
    var body = extra
    body["state"] = state
    body["appState"] = appState
    body["locked"] = !protectedDataAvailable
    log?.write(["type": "state"].merging(body) { a, _ in a })
    send("onState", body)
  }

  private func send(_ name: String, _ body: [String: Any]) {
    var payload = body
    payload["sessionId"] = sessionId ?? ""
    payload["generation"] = generation
    payload["nativeTime"] = Date().timeIntervalSince1970 * 1000
    emit?(name, payload)
  }

  /// Port *types* only (e.g. MicrophoneBuiltIn, BluetoothHFP). Port names can contain
  /// a person's name ("Sam's AirPods") and are deliberately never recorded.
  static func inputRoute() -> String {
    let inputs = AVAudioSession.sharedInstance().currentRoute.inputs
    return inputs.isEmpty ? "none" : inputs.map { $0.portType.rawValue }.joined(separator: ",")
  }

  static func thermalString() -> String {
    switch ProcessInfo.processInfo.thermalState {
    case .nominal: return "nominal"
    case .fair: return "fair"
    case .serious: return "serious"
    case .critical: return "critical"
    @unknown default: return "unknown"
    }
  }

  static func environment() -> [String: Any] {
    var info = utsname()
    uname(&info)
    let machine = withUnsafeBytes(of: &info.machine) { raw in
      String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
    }
    let session = AVAudioSession.sharedInstance()
    return [
      "platform": "ios",
      "model": machine,
      "osVersion": UIDevice.current.systemVersion,
      "appBuild": Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "",
      "category": session.category.rawValue,
      "mode": session.mode.rawValue,
      "sampleRate": session.sampleRate,
      "route": inputRoute(),
    ]
  }
}

struct Stats {
  var startedAt = Date()
  var lastBufferHost: CFTimeInterval?
  var buffers = 0
  var frames = 0
  var capturedSeconds = 0.0
  var gaps = 0
  var maxGapMs = 0.0
  var stalls = 0
  var interruptions = 0
  var restarts = 0
  var routeChanges = 0
  var speechSegments = 0
  var staleDropped = 0
  var levelSum = 0.0
  var levelCount = 0
  var peakDb = -160.0
}

/// Energy-based speech-activity detector with an adaptive noise floor. It stands in for
/// command segmentation (#47) so the spike can show segment delivery while locked.
struct Vad {
  private var floor = -60.0
  private var inSpeech = false
  private var speechSeconds = 0.0
  private var silenceSeconds = 0.0
  private var peak = -160.0

  mutating func feed(db: Double, seconds: Double) -> (duration: Double, peakDb: Double)? {
    if db < floor + 6 { floor = floor * 0.98 + db * 0.02 }
    let loud = db > max(floor + 12, -50)
    if loud {
      speechSeconds += seconds
      silenceSeconds = 0
      peak = max(peak, db)
      if speechSeconds >= 0.15 { inSpeech = true }
      return nil
    }
    if inSpeech {
      silenceSeconds += seconds
      if silenceSeconds >= 0.4 {
        let segment = (duration: speechSeconds, peakDb: peak)
        reset()
        return segment
      }
      return nil
    }
    reset()
    return nil
  }

  private mutating func reset() {
    inSpeech = false
    speechSeconds = 0
    silenceSeconds = 0
    peak = -160
  }
}

/// Append-only JSON-lines evidence file in Documents/audio-probe (visible in the Files app).
final class EvidenceLog {
  let url: URL
  private let handle: FileHandle?
  private let started = CACurrentMediaTime()
  private let iso: ISO8601DateFormatter = {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f
  }()

  static func directory() -> URL {
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    return docs.appendingPathComponent("audio-probe", isDirectory: true)
  }

  init(sessionId: String) {
    let dir = Self.directory()
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let stamp = ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: ":", with: "")
    url = dir.appendingPathComponent("\(stamp)-\(sessionId.prefix(8)).jsonl")
    FileManager.default.createFile(atPath: url.path, contents: nil,
                                   attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    handle = try? FileHandle(forWritingTo: url)
  }

  func write(_ entry: [String: Any]) {
    var line = entry
    line["t"] = iso.string(from: Date())
    line["mono"] = ((CACurrentMediaTime() - started) * 1000).rounded() / 1000
    guard JSONSerialization.isValidJSONObject(line),
          var data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys]) else { return }
    data.append(0x0A)
    handle?.seekToEndOfFile()
    handle?.write(data)
  }

  func close() {
    try? handle?.synchronize()
    try? handle?.close()
  }
}
