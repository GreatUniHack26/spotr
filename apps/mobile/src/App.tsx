import {
  decide, defaultExerciseCatalogue as exercises, lastSet, makeWorkoutCommands, metricsFor, parseCommand, parseCommandResult,
  type Intent, type Parsed, type Source, type Transcript, type WorkoutCommands, type WorkoutEvent, type WorkoutStore,
} from '@spotr/domain';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { openStore } from './data';
import { commitCommand } from './data/commands';
import { deleteAudio, getProxyStatus, synthesize, transcribeAudio, type CloudSettings } from './voice/elevenlabs';
import { realtimeKeyterms } from './voice/keyterms';
import { hasLocalRecognition, localRecognizer } from './voice/local';
import { supportsPcm } from './voice/mic';
import { cloudVoiceIssue, confidenceLabel, type InputSource, type ProxyStatus } from './voice/presentation';
import { FallbackRecognizer } from './voice/recognizer';
import { startRealtime, voiceSilenceMs, type RealtimeSession } from './voice/realtime';
import { loadWakePhrase, saveWakePhrase } from './voice/settings';
import { afterWakePhrase, defaultWakePhrase, normalizeWakePhrase } from './voice/wake';

const hint = 'Try “start bench press”, “60 kg for 8”, “that was 7 reps”, “same again”, or “undo”.';
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';

function describe(intent: Intent) {
  if (intent.kind === 'start') return intent.exercise ? `Start ${intent.exercise.name}` : 'Start workout';
  if (intent.kind === 'undo') return intent.target === 'set' ? 'Undo last set' : 'Undo last action';
  if (intent.kind === 'same') return 'Repeat last set';
  if (!('metrics' in intent)) return '';
  const { reps, weight } = intent.metrics;
  return [intent.kind === 'log' ? 'Log' : 'Correct to', reps === undefined ? '' : `${reps} reps`,
    weight ? `${weight.value} ${weight.unit}` : '',
    intent.kind === 'log' && intent.exercise ? `for ${intent.exercise.name}` : ''].filter(Boolean).join(' ');
}

export default function App() {
  const [workout, setWorkout] = useState<{ store: WorkoutStore; commands: WorkoutCommands } | null>(null);
  const commands = workout?.commands;
  const [events, setEvents] = useState<WorkoutEvent[]>([]);
  const [status, setStatus] = useState('Opening local SQLite…');
  const [input, setInput] = useState('');
  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const [pending, setPending] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'busy'>('idle');
  const [cloud, setCloud] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  const [token, setToken] = useState('');
  const [handsFree, setHandsFree] = useState(false);
  const [wakePhrase, setWakePhrase] = useState(defaultWakePhrase);
  const [wakeInput, setWakeInput] = useState(defaultWakePhrase);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const beep = useAudioPlayer(require('../assets/command-beep.wav'));
  const spoken = useAudioPlayer(null);
  const feedbackVersion = useRef(0);
  const busy = useRef(false);
  const localAvailable = useRef(false);
  const realtime = useRef<RealtimeSession | null>(null);
  const latestVoiceHandler = useRef<((result: Transcript) => Promise<void>) | null>(null);
  const waitingForConfirm = useRef(false);
  const audioUri = useRef<string | null>(null);
  const capture = useRef<Awaited<ReturnType<FallbackRecognizer['start']>>>(null);
  const captureTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const state = commands?.project(events) ?? null;
  const previous = lastSet(state);
  const prior = previous ? metricsFor(previous.record) : undefined;
  const priorFor = (intent: Intent) => intent.kind === 'log' && intent.exercise &&
    intent.exercise.id !== state?.activeBlock?.exercise_id ? undefined : prior;
  const endpoint = process.env.EXPO_PUBLIC_VOICE_PROXY_URL ||
    (Platform.OS === 'web' ? globalThis.location.origin : '');
  const testerToken = token.trim();
  const cloudIssue = cloudVoiceIssue(endpoint, testerToken, proxyStatus);
  const settings: CloudSettings | null = cloud && !cloudIssue ? { endpoint, token: testerToken } : null;

  useEffect(() => {
    void hasLocalRecognition().then(available => { localAvailable.current = available; }).catch(() => {});
    let active = true;
    void loadWakePhrase().then(value => {
      if (!active || !value) return;
      const phrase = normalizeWakePhrase(value);
      setWakePhrase(phrase);
      setWakeInput(phrase);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!cloud || !endpoint) return;
    let active = true;
    void getProxyStatus(endpoint).then(result => { if (active) setProxyStatus(result); });
    return () => { active = false; };
  }, [cloud, endpoint]);

  useEffect(() => {
    let active = true;
    openStore().then(async repository => {
      const saved = await repository.listEvents();
      if (!active) return;
      setWorkout({ store: repository, commands: makeWorkoutCommands(repository, {
        uuid: randomUUID, now: () => new Date().toISOString(),
        timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      }) });
      setEvents(saved);
      setStatus('Ready. Your workout is stored on this device.');
    }).catch(error => { if (active) setStatus(message(error)); });
    return () => {
      active = false;
      clearTimeout(captureTimeout.current);
      void capture.current?.stop(true).catch(() => {});
      realtime.current?.stop(true);
      void Speech.stop();
    };
  }, []);

  useEffect(() => {
    const listener = spoken.addListener('playbackStatusUpdate', playback => {
      if (playback.didJustFinish && audioUri.current) {
        deleteAudio(audioUri.current);
        audioUri.current = null;
      }
    });
    return () => {
      listener.remove();
      if (audioUri.current) deleteAudio(audioUri.current);
    };
  }, [spoken]);

  function stopFeedback() {
    feedbackVersion.current++;
    void Speech.stop();
    spoken.pause();
    if (audioUri.current) {
      deleteAudio(audioUri.current);
      audioUri.current = null;
    }
  }

  async function speak(text: string) {
    stopFeedback();
    const version = feedbackVersion.current;
    if (settings) {
      try {
        const uri = await synthesize(settings, text);
        if (version !== feedbackVersion.current) {
          deleteAudio(uri);
          return;
        }
        audioUri.current = uri;
        spoken.replace(uri);
        spoken.play();
        return;
      } catch {
        // Use system speech if cloud audio is unavailable.
      }
    }
    if (version !== feedbackVersion.current) return;
    if (Platform.OS === 'web') {
      const system = globalThis.speechSynthesis;
      const voice = system?.getVoices().find(voice => voice.localService && voice.lang.startsWith('en'));
      if (voice) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = voice;
        system.speak(utterance);
      }
    } else {
      Speech.speak(text, { language: 'en-US' });
    }
  }

  async function commit(command: Parsed, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed') {
    if (!workout) return;
    setEvents(await commitCommand(workout.store, workout.commands, command.intent, source, review));
    setStatus(review === 'check_me' ? 'Saved · check me' : 'Saved on this device.');
  }

  async function handle(result: Transcript, source: InputSource) {
    setTranscript(result.text);
    const outcome = parseCommandResult(result, exercises, undefined, prior);
    if (outcome && 'options' in outcome) {
      setParsed(null);
      const prompt = `Which exercise? Try “start” followed by one of: ${outcome.options.map(exercise => exercise.name).join(', ')}.`;
      setStatus(prompt);
      if (source === 'voice') void speak(prompt);
      return;
    }
    const command = outcome;
    setParsed(command ? { command, source } : null);
    if (!command) {
      setStatus(`Command not recognized. ${hint}`);
      if (source === 'voice') void speak('I didn’t recognize that. Please try again.');
      return;
    }
    if (source === 'manual' && !command.inferredCorrection && !command.exerciseNeedsConfirmation) {
      return commit(command, source, 'confirmed');
    }
    const decision = decide(command, priorFor(command.intent));
    if (decision === 'reask') {
      setStatus('I’m not sure about the numbers. Please say the command again.');
      void speak('Please repeat the command.');
    } else if (decision === 'confirm') {
      setPending({ command, source });
      setStatus('Check the command before it is saved.');
      if (source === 'voice') void speak(`Did you mean: ${describe(command.intent)}?`);
    } else {
      await commit(command, source, decision === 'check_me' ? 'check_me' : 'unreviewed');
      if (decision === 'beep') {
        await beep.seekTo(0).catch(() => {});
        beep.play();
      } else {
        void speak('Saved. Please check that set.');
      }
    }
  }

  useEffect(() => {
    latestVoiceHandler.current = result => handle(result, 'voice');
    waitingForConfirm.current = !!pending;
  });

  async function stopVoice() {
    if (realtime.current) {
      realtime.current.stop();
      return;
    }
    const session = capture.current;
    if (!session) return;
    capture.current = null;
    clearTimeout(captureTimeout.current);
    setPhase('busy');
    setStatus('Processing command…');
    try {
      const result = await session.stop();
      if (result) await handle(result, 'voice');
      else setStatus('No speech recognized. Try again or type a command.');
    } catch (error) {
      setStatus(message(error));
    } finally {
      setPhase('idle');
      busy.current = false;
    }
  }

  async function listenRealtime(cloudSettings: CloudSettings) {
    let armedUntil = 0;
    let received = false;
    const session = await startRealtime(cloudSettings, {
      continuous: handsFree,
      keyterms: realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id),
      onPartial(text) {
        if (!handsFree || armedUntil > Date.now() || afterWakePhrase({ text }, wakePhrase)) setTranscript(text);
      },
      onFinal(result) {
        if (handsFree && (busy.current || waitingForConfirm.current)) return;
        let command = result;
        if (handsFree) {
          const activated = afterWakePhrase(result, wakePhrase);
          if (activated) {
            if (!activated.text) {
              armedUntil = Date.now() + 5000;
              setStatus('Wake phrase heard. Say your workout command.');
              return;
            }
            command = activated;
          } else if (armedUntil <= Date.now()) return;
          armedUntil = 0;
        }
        received = true;
        busy.current = true;
        if (!handsFree) setPhase('busy');
        void latestVoiceHandler.current?.(command).catch(error => setStatus(message(error))).finally(() => {
          busy.current = false;
          if (!handsFree) setPhase('idle');
        });
      },
      onEnd(error) {
        realtime.current = null;
        if (!handsFree && received) return;
        busy.current = false;
        setPhase('idle');
        setStatus(error ? error.message : handsFree ? 'Hands-free listening stopped.' : 'No speech recognized. Try again or type a command.');
      },
    });
    realtime.current = session;
    setPhase('recording');
    if (handsFree) busy.current = false;
    setStatus(handsFree ? `Listening for “${wakePhrase}”…` : 'Listening… pauses end the command.');
  }

  async function startVoice() {
    if (busy.current || !commands || pending) return;
    busy.current = true;
    setPhase('starting');
    stopFeedback();
    setTranscript('');
    setParsed(null);
    setStatus('Starting microphone…');
    try {
      if (handsFree && (!settings || !supportsPcm())) {
        throw new Error('Hands-free listening requires ElevenLabs and realtime microphone support. Expo Go supports push-to-talk.');
      }
      if (settings && supportsPcm() && (handsFree || !localAvailable.current)) {
        try {
          await listenRealtime(settings);
          return;
        } catch (error) {
          if (handsFree) throw error;
          setStatus('Realtime voice unavailable. Starting push-to-talk…');
        }
      }
      await setAudioModeAsync({ playsInSilentMode: true });
      const recognizer = new FallbackRecognizer(
        localRecognizer, {
          async start() {
            const permission = await requestRecordingPermissionsAsync();
            if (!permission.granted) throw new Error('Microphone permission was denied. You can still type a command.');
            await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
            try {
              await recorder.prepareToRecordAsync();
              recorder.record();
            } catch (error) {
              await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
              throw error;
            }
            let heardSpeech = false;
            let quietSince = 0;
            const meter = setInterval(() => {
              const level = recorder.getStatus().metering;
              if (level === undefined) return;
              if (level >= -38) {
                heardSpeech = true;
                quietSince = 0;
              } else if (heardSpeech) {
                quietSince ||= Date.now();
                if (Date.now() - quietSince >= voiceSilenceMs) void stopVoice();
              }
            }, 100);
            return {
              async stop() {
                clearInterval(meter);
                try {
                  await recorder.stop();
                  return { transcript: null, uri: recorder.uri };
                } finally {
                  await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
                }
              },
            };
          },
        },
        uri => {
          if (!settings) throw new Error('Cloud voice is disabled.');
          return transcribeAudio(settings, uri);
        },
        deleteAudio,
        result => {
          const command = parseCommand(result, exercises, undefined, prior);
          return !command || Object.values(command.confidence).some(score => score === null) ||
            decide(command, priorFor(command.intent)) === 'reask';
        },
        Platform.OS === 'web',
      );
      capture.current = await recognizer.start({ saveAudio: !!settings, onTranscript: setTranscript, onEnd: () => { void stopVoice(); } });
      if (!capture.current) throw new Error(cloud && cloudIssue
        ? `On-device recognition is unavailable. ElevenLabs: ${cloudIssue} You can still type a command.`
        : 'On-device recognition is unavailable. Type a command or enable the optional voice service.');
      setPhase('recording');
      setStatus('Listening… tap Stop if the microphone does not stop automatically.');
      captureTimeout.current = setTimeout(() => { void stopVoice(); }, 12_000);
    } catch (error) {
      setStatus(message(error));
      setPhase('idle');
      busy.current = false;
    }
  }

  async function submit() {
    if (!commands || !input.trim() || busy.current || pending) return;
    busy.current = true;
    setPhase('busy');
    stopFeedback();
    try {
      await handle({ text: input.trim() }, 'manual');
      setInput('');
    } catch (error) {
      setStatus(message(error));
    } finally {
      busy.current = false;
      setPhase(realtime.current ? 'recording' : 'idle');
    }
  }

  async function accept() {
    if (!pending || busy.current) return;
    busy.current = true;
    setPhase('busy');
    stopFeedback();
    setPending(null);
    try {
      await commit(pending.command, pending.source, 'confirmed');
      if (pending.source === 'voice') void speak('Saved.');
    } catch (error) {
      setStatus(message(error));
    } finally {
      busy.current = false;
      setPhase(realtime.current ? 'recording' : 'idle');
    }
  }

  const disabled = !commands || phase !== 'idle' || !!pending;
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <StatusBar style="dark" />
      <Text style={styles.title} accessibilityRole="header">Spotr</Text>
      <Text style={styles.muted}>Local-first workout voice tester</Text>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">Command</Text>
        <Text style={styles.muted}>{hint}</Text>
        <Button label={phase === 'recording' ? 'Stop listening' : 'Start listening'} disabled={phase !== 'recording' && disabled}
          action={() => { void (phase === 'recording' ? stopVoice() : startVoice()); }} />
        <TextInput style={styles.input} placeholder="Type a workout command" accessibilityLabel="Workout command"
          value={input} onChangeText={setInput} onSubmitEditing={() => { void submit(); }} editable={!disabled} />
        <Button label="Run typed command" disabled={disabled || !input.trim()} action={() => { void submit(); }} />
        <Text style={styles.muted} accessibilityLiveRegion="polite">{status}</Text>
        {!!transcript && <Text style={styles.body}>Transcript: {transcript}</Text>}
        {!!parsed && <Text style={styles.body}>Command: {describe(parsed.command.intent)}{confidenceLabel(parsed.source, parsed.command.confidence)}</Text>}
        {!!pending && <View style={styles.row}>
          <Button label="Confirm command" action={() => { void accept(); }} />
          <Button label="Cancel" action={() => { stopFeedback(); setPending(null); setStatus('Command discarded.'); }} />
        </View>}
      </View>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">Current workout</Text>
        {!state && <Text style={styles.muted}>No active workout yet.</Text>}
        {state?.blocks.map(block => <View key={block.id} style={styles.details}>
          <Text style={styles.body}>{block.exercise_name}{state.activeBlock?.id === block.id ? ' · active' : ''}</Text>
          {state.sets.filter(set => set.record.block_id === block.id).map(({ record }) => {
            const { reps, weight } = metricsFor(record);
            return <Text key={record.id} style={styles.muted}>
              {reps} reps{weight ? ` × ${weight.value} ${weight.unit}` : ''}{record.review_state === 'check_me' ? ' · check me' : ''}
            </Text>;
          })}
        </View>)}
      </View>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">Event log · {events.length}</Text>
        {!events.length && <Text style={styles.muted}>No events yet.</Text>}
        {[...events].reverse().slice(0, 20).map(event => <Text style={styles.muted} key={event.id}>
          #{event.lamport} {event.event_type === 'command' ? event.payload.operations
            .map(op => op.op === 'set.put' && op.corrects_event_id ? 'set.correct' : op.op).join(', ') : event.event_type}
        </Text>)}
      </View>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">Optional ElevenLabs voice</Text>
        <Text style={styles.muted}>When enabled, supported devices stream microphone audio to ElevenLabs while listening; other devices can upload a recording after push-to-talk. Spoken feedback sends the prompt text. Your workout stays in local SQLite.</Text>
        <Switch value={cloud} onValueChange={value => { setProxyStatus(null); setCloud(value); }}
          disabled={phase !== 'idle'} accessibilityLabel="Enable ElevenLabs voice" />
        {cloud && <Text style={styles.muted} accessibilityLiveRegion="polite">
          ElevenLabs: {cloudIssue ?? 'Server ready; token will be checked when used.'}
        </Text>}
        {cloud && !!endpoint && <TextInput style={styles.input} placeholder="Tester access token" accessibilityLabel="Tester access token"
          secureTextEntry autoCapitalize="none" autoCorrect={false} value={token} onChangeText={setToken} editable={phase === 'idle'} />}
        <Text style={styles.body}>Hands-free wake phrase</Text>
        <Switch value={handsFree} onValueChange={setHandsFree} disabled={phase !== 'idle'}
          accessibilityLabel="Enable hands-free listening" />
        <Text style={styles.muted}>Start listening, then say “{wakePhrase}” before each command. Audio is streamed even before the wake phrase; only commands after it are acted on.</Text>
        <TextInput style={styles.input} value={wakeInput} onChangeText={setWakeInput} maxLength={60}
          autoCapitalize="none" accessibilityLabel="Wake phrase" editable={phase === 'idle'} />
        <Button label="Save wake phrase" disabled={phase !== 'idle' || normalizeWakePhrase(wakeInput) === wakePhrase}
          action={() => {
            const phrase = normalizeWakePhrase(wakeInput);
            void saveWakePhrase(phrase).then(() => {
              setWakePhrase(phrase);
              setWakeInput(phrase);
            }).catch(error => setStatus(message(error)));
          }} />
      </View>
    </ScrollView>
  );
}

function Button({ label, action, disabled = false }: { label: string; action: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
    style={[styles.button, disabled && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f6f7f9' },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 62, paddingBottom: 36, gap: 14 },
  title: { fontSize: 38, fontWeight: '800', color: '#142539' },
  heading: { fontSize: 19, fontWeight: '700', color: '#142539' },
  body: { fontSize: 16, color: '#142539' },
  muted: { fontSize: 15, color: '#425268', lineHeight: 21 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, gap: 10 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  details: { gap: 4 },
  input: { minHeight: 46, padding: 10, borderColor: '#78889c', borderWidth: 1, borderRadius: 8, color: '#142539' },
  button: { minHeight: 44, padding: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#104b75' },
  disabled: { opacity: 0.48 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
