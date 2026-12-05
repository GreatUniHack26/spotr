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

## Noisy-gym retune

Re-scored the same Scribe v2 WAVs at 10/5/0 dB using workout keyterms and
the spoken-parser repairs. The fifteen overlap WAVs per level were regenerated
from the same speech/noise stems with prompt-reference subtraction. The before
column here is the **feature matcher** from the preceding tables, not the
pre-feature matcher.

| SNR | Wake hits, before → after | False wakes, before → after | Standalone intent + slots, before → after | Conversation turns, before → after |
|---:|---:|---:|---:|---:|
| 10 dB | 116/165 → 147/165 | 0/185 → 2/185 | 125/200 → 150/200 | 87/150 → 100/150 |
| 5 dB | 78/165 → 126/165 | 0/185 → 2/185 | 98/200 → 137/200 | 58/150 → 85/150 |
| 0 dB | 31/165 → 67/165 | 0/185 → 1/185 | 63/200 → 93/200 | 47/150 → 54/150 |

The false wakes were transcripts of distractors such as “hey speaker, lower the
volume” rewritten to “hey spotr.” None parsed as workout commands. This is a
measured wake hit/false wake trade-off, not an across-the-board gain. Spoken
slot repairs require confirmation; decision thresholds were not lowered.

### Realtime interruption after modeled echo cancellation

The user starts 300 ms after the prompt. The harness estimates the gain of the
known, aligned prompt from the pre-user section and subtracts that reference
from the captured mixture. It sends 100 ms frames at wall-clock rate to
Scribe v2 Realtime and feeds actual partials to the conversation gate.
Latency is measured from user speech onset to the cancellation callback.

| SNR | Cancellation callbacks before prompt end | Latency median / range | Trigger matched intended “no” | Premature |
|---:|---:|---:|---:|---:|
| 10 dB | 15/15 | 1,901 ms / 1,884–2,191 ms | 13/15 | 0/15 |
| 5 dB | 15/15 | 1,899 ms / 1,880–2,015 ms | 12/15 | 0/15 |
| 0 dB | 15/15 | 1,902 ms / 1,885–1,918 ms | 2/15 | 0/15 |

Incorrect triggers may be gym chatter. None of the 45 batch overlap transcripts
successfully completed the pending discard in end-to-end text replay. These
measurements do not establish physical-device AEC, browser DSP, or acceptable
interruption latency. Apple on-device remains unavailable on this Mac.
