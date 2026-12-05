import Foundation
import Speech

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(2)
}

let args = CommandLine.arguments
let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
guard let recognizer, recognizer.supportsOnDeviceRecognition else {
    fail("Apple en-US on-device speech is unavailable on this Mac.")
}
guard args.count >= 2 else { fail("Usage: apple-speech --probe | audio.wav [contextual terms...]") }
guard args[1] != "--probe" else {
    print("Apple on-device speech supported; authorization: \(SFSpeechRecognizer.authorizationStatus().rawValue)")
    exit(0)
}
guard SFSpeechRecognizer.authorizationStatus() == .authorized else {
    fail("Speech recognition authorization is not granted for this executable.")
}
let request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: args[1]))
request.requiresOnDeviceRecognition = true
request.shouldReportPartialResults = false
request.contextualStrings = Array(args.dropFirst(2))
request.taskHint = .dictation
let task = recognizer.recognitionTask(with: request) { result, error in
    if let error { fail(error.localizedDescription) }
    guard let result, result.isFinal else { return }
    let best = result.bestTranscription
    let words: [[String: Any]] = best.segments.map {
        ["text": $0.substring, "confidence": $0.confidence > 0 && $0.confidence < 1 ? Int(($0.confidence * 100).rounded()) as Any : NSNull()]
    }
    let data = try! JSONSerialization.data(withJSONObject: ["text": best.formattedString, "words": words, "recognition": "on_device"])
    FileHandle.standardOutput.write(data)
    exit(0)
}
DispatchQueue.main.asyncAfter(deadline: .now() + 30) { task.cancel(); fail("Apple recognition timed out.") }
RunLoop.main.run()
