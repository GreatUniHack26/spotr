# Synthetic gym evaluation results

Scribe v2 batch, 200 standalone samples and fifteen ten-turn scripts per noise level
(1,400 clips).
US, UK and Australian premade voices; speech, synthetic clanks and rhythm behind each
clip. This run allowed logging of synthetic audio because this ElevenLabs account does
not support zero-retention STT. App retention defaults were not changed.

| SNR | Wake hits, old → new | False wakes, old → new | Standalone intent + slots | Conversation turns | Overlapped discard |
|---:|---:|---:|---:|---:|---:|
| 20 dB | 73/165 → 149/165 | 0/185 → 0/185 | 161/200 | 103/150 | 0/15 |
| 10 dB | 69/165 → 116/165 | 0/185 → 0/185 | 125/200 | 87/150 | 0/15 |
| 5 dB | 51/165 → 78/165 | 0/185 → 0/185 | 98/200 | 58/150 | 0/15 |
| 0 dB | 22/165 → 31/165 | 0/185 → 0/185 | 63/200 | 47/150 | 0/15 |

| SNR | US wake hits | UK wake hits | AU wake hits |
|---:|---:|---:|---:|
| 20 dB | 25/55 → 53/55 | 24/55 → 55/55 | 24/55 → 41/55 |
| 10 dB | 26/55 → 47/55 | 28/55 → 48/55 | 15/55 → 21/55 |
| 5 dB | 19/55 → 34/55 | 23/55 → 34/55 | 9/55 → 10/55 |
| 0 dB | 10/55 → 15/55 | 12/55 → 16/55 | 0/55 → 0/55 |

Each accent is represented by one synthetic voice and does not support accent-wide
conclusions. The old/new wake columns compare identical transcripts against the
matcher at `0f4f864` and the feature matcher, not different recognizers. Conversation
turn scores include the intentionally unsupported question turn.

The overlapped discard test did not pass: examples included “Confirmed. No” and
“Confirmed”, with the provider retaining part of the prompt. Batch text cannot show
whether partial recognition would have stopped live playback sooner. Keep strict
whole-reply confirmation to avoid saving from assistant echo. Next, exercise short
interruptions with realtime STT and device echo cancellation in an actual noisy room
before changing recognition thresholds or selecting an engine.

Apple Speech reported on-device support but file transcription failed with
`Siri and Dictation are disabled`; there is no comparable Apple score. A separate
text replay also exposed “I need a spotter for the bench” as an accidental wake on the
first alias implementation. The alias now requires utterance onset (or a short filler
before it); a domain regression covers this, independently of the acoustic sample.
