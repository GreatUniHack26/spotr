# Synthetic gym smoke results

Scribe v2 batch, 12 standalone samples and three ten-turn scripts per noise level.
US, UK and Australian premade voices; speech, synthetic clanks and rhythm behind each
clip. This run allowed logging of synthetic audio because this ElevenLabs account does
not support zero-retention STT. App retention defaults were not changed.

| SNR | Wake hits, old → new | False wakes, old → new | Standalone intent + slots | Conversation turns | Overlapped discard |
|---:|---:|---:|---:|---:|---:|
| 20 dB | 9/12 → 10/12 | 0/30 → 0/30 | 9/12 | 21/30 | 0/3 |
| 10 dB | 9/12 → 9/12 | 0/30 → 0/30 | 8/12 | 24/30 | 0/3 |
| 5 dB | 7/12 → 7/12 | 0/30 → 0/30 | 7/12 | 17/30 | 0/3 |
| 0 dB | 4/12 → 4/12 | 0/30 → 0/30 | 5/12 | 5/30 | 0/3 |

The AU sample had 2/4 wake hits at 20 and 10 dB, and 0/4 at 5 and 0 dB.
These are small groups and do not support accent-wide conclusions. The old/new wake
columns compare identical transcripts, not different recognizers.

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
