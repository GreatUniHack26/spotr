# Synthetic gym voice evaluation

From the repository root, use the workspace Node version and keep the output outside git:

```sh
node apps/mobile/scripts/voice-eval/run.mjs --manifest
xcrun swiftc apps/mobile/scripts/voice-eval/apple.swift -o "$HOME/spotr-voice-eval/apple-speech"
"$HOME/spotr-voice-eval/apple-speech" --probe
node apps/mobile/scripts/voice-eval/run.mjs --apple "$HOME/spotr-voice-eval/apple-speech"
```

The script needs ffmpeg, an authorized Apple Speech executable for the Apple engine, and
`ELEVENLABS_API_KEY` in the process environment. Defaults are 200 standalone samples,
15 ten-turn scripts, 20/10/5/0 dB, and both engines. For a smaller run:

```sh
node apps/mobile/scripts/voice-eval/run.mjs --count 12 --conversations 3 --engines elevenlabs
```

Provider logging is disabled by default. If the plan rejects zero-retention STT, the
`--allow-provider-logging` flag explicitly permits provider logging of **generated test
audio only**. It does not change the app or proxy retention settings.

The harness creates speech from fixed synthetic text using US, UK and Australian voices,
with speed, level and filtering variations. It adds a synthetic mix of plate-like impacts,
rhythm and competing speech, scaling the background by per-clip RMS. Barge-in fixtures
also overlap an assistant prompt. A rerun reuses generated files and cached transcripts
for the same corpus. The baseline column replays the same STT output through the wake
matcher at `--baseline`; other metrics describe the current parser and conversation gate.

Results are offline estimates, not physical-device acceptance: Apple runs on macOS,
and the main transcription score uses batch Scribe v2. The batch barge-in column replays
whole STT text through the interruption decision after subtracting the known prompt track.
Pass `--realtime-barge --engines elevenlabs --snr 10,5,0` to also stream those overlap
fixtures to Scribe v2 Realtime at speech rate and write `barge-timing.md`. This measures
latency from the fixed speech onset to the partial that triggers cancellation, and checks
whether the partial matched the user's reply. The synthetic reference subtraction does
not model iPhone acoustic echo cancellation, microphone routing, or utterance loss during
restarts. Voice transformations are not substitutes for real unclear or fatigued speech.
The question turn intentionally measures unsupported input rather than treating it as a
successful conversational answer.
