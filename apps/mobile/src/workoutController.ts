import {
  defaultExerciseCatalogue as exercises, lastSet, makeWorkoutCommands, parseCommandResult,
  type CloudVoiceId, type Intent, type Parsed, type Source, type Transcript, type WorkoutCommands, type WorkoutEvent, type WorkoutStore,
} from '@spotr/domain';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { canOpenWorkout, defaultPreferences, shouldRequireActivation, type Preferences } from './ui/preferences';
import { loadPreferences, loadRestDeadline, savePreferences } from './ui/storage';
import { useRestTimer } from './ui/useRestTimer';
import { openStore } from './data';
import { commitCommand } from './data/commands';
import { useWorkoutNative } from './native/useWorkoutNative';
import { startBackgroundWorkout } from './native/backgroundWorkoutStart';
import { duckAudio, mixAudio } from './voice/audioMode';
import { decideTranscript } from './voice/confidence';
import { createConversation } from './voice/conversation';
import { deleteAudio, getProxyStatus, synthesize, transcribeAudio, type CloudSettings } from './voice/elevenlabs';
import {
  createFeedbackEchoGuard, createVoiceFeedback, localWebVoice, playSavedFeedback, voiceFeedback, watchClipStatus,
  type FeedbackSpeechOptions, type VoiceFeedback,
} from './voice/feedback';
import { realtimeKeyterms } from './voice/keyterms';
import { localRecognizer } from './voice/local';
import { createLocalContinuousRecognizer } from './voice/local-continuous';
import { supportsPcm } from './voice/mic';
import { readVoicePermission } from './voice/permissions';
import { cloudVoiceIssue, confidenceLabel, type InputSource, type ProxyStatus } from './voice/presentation';
import { FallbackRecognizer, type Capture } from './voice/recognizer';
import { startRealtime, voiceSilenceMs, type RealtimeSession } from './voice/realtime';
import { allowRecordingHaptics } from './voice/recordingHaptics';
import { loadWakePhrase, saveWakePhrase } from './voice/settings';
import { afterWakePhrase, defaultWakePhrase, normalizeWakePhrase } from './voice/wake';
import { confirmationReply, shouldAutoListen, shouldRenewSession } from './voice/session';
import { useFeedbackTone } from './voice/useFeedbackTone';
import { metricsInUnit } from './workoutPresentation';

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

export function useWorkoutController(openVoice?: () => void) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [preferenceError, setPreferenceError] = useState('');
  const feedbackEnabled = useRef(true);
  const [onboardingSound, setOnboardingSound] = useState(true);
  const [workout, setWorkout] = useState<{ store: WorkoutStore; commands: WorkoutCommands } | null>(null);
  const commands = workout?.commands;
  const [events, setEvents] = useState<WorkoutEvent[]>([]);
  const [status, setStatus] = useState('Getting your workout ready…');
  const [input, setInput] = useState('');
  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const [pending, setPending] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const pendingCommand = useRef<typeof pending>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'busy'>('idle');
  const [listeningSessionStarted, setListeningSessionStarted] = useState(false);
  const [conversationActive, setConversationActive] = useState(false);
  const [conversation] = useState(() => createConversation(active => {
    setConversationActive(active);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(active
      ? 'Conversation active. Speak without the wake phrase.' : 'Conversation ended. Say the wake phrase to start again.');
  }));
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  const cloud = preferences?.cloud ?? defaultPreferences.cloud;
  const handsFree = preferences?.handsFree ?? defaultPreferences.handsFree;
  const autoListenPending = useRef(false);
  const [wakePhrase, setWakePhrase] = useState(defaultWakePhrase);
  const [wakeReady, setWakeReady] = useState(false);
  const [wakeInput, setWakeInput] = useState(defaultWakePhrase);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const spoken = useAudioPlayer(null, { keepAudioSessionActive: Platform.OS === 'ios' });
  const tone = useFeedbackTone();
  const echoGuard = useRef(createFeedbackEchoGuard());
  const feedbackVersion = useRef(0);
  const cancelQueuedFeedback = useCallback(() => { feedbackVersion.current++; }, []);
  const restChime = useAudioPlayer(require('../assets/rest-chime.wav'), {
    keepAudioSessionActive: listeningSessionStarted || phase === 'starting' || phase === 'recording',
  });
  const rest = useRestTimer(() => {
    if (Platform.OS === 'ios' && AppState.currentState === 'active') {
      AccessibilityInfo.announceForAccessibilityWithOptions('Rest complete', { queue: true });
    }
    if (!feedbackEnabled.current) return;
    void restChime.seekTo(0).then(() => {
      if (feedbackEnabled.current) restChime.play();
    }).catch(() => {});
  });
  const restoreRest = rest.restore;
  const busy = useRef(false);
  const realtime = useRef<RealtimeSession | null>(null);
  const localContinuous = useRef<Capture | null>(null);
  const latestVoiceHandler = useRef<((result: Transcript) => Promise<void>) | null>(null);
  const speechPrompt = useRef<string | undefined>(undefined);
  const speechRequest = useRef<AbortController | null>(null);
  const capture = useRef<Awaited<ReturnType<FallbackRecognizer['start']>>>(null);
  const [feedback] = useState(() => createVoiceFeedback({
    duck: kind => duckAudio(kind, () => !!(capture.current || localContinuous.current || realtime.current)),
    playClip(uri, finish, playbackChanged) {
      let backgrounded = false;
      const listener = spoken.addListener('playbackStatusUpdate', watchClipStatus(finish, playing => {
        playbackChanged(playing && !backgrounded);
      }));
      const background = Platform.OS === 'ios' ? AppState.addEventListener('change', state => {
        if (state === 'background') {
          backgrounded = true;
          playbackChanged(false);
        } else if (state === 'active' && backgrounded) {
          backgrounded = false;
          if (spoken.playing) playbackChanged(true);
        }
      }) : undefined;
      function stop() {
        listener.remove();
        background?.remove();
        spoken.pause();
        spoken.replace(null);
      }
      try {
        spoken.replace(uri);
        spoken.play();
      } catch (error) { stop(); throw error; }
      return { stop };
    },
    playSpeech(text, finish, { voiceIdentifier }) {
      if (Platform.OS === 'web') {
        const system = globalThis.speechSynthesis;
        const voice = system && localWebVoice(system.getVoices(), voiceIdentifier);
        if (voice) {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.voice = voice;
          utterance.onend = utterance.onerror = finish;
          system.speak(utterance);
          return { stop: () => system.cancel() };
        }
        finish();
        return { stop() {} };
      }
      Speech.speak(text, {
        language: 'en-US', voice: voiceIdentifier ?? undefined, useApplicationAudioSession: true,
        onDone: finish, onStopped: finish, onError: finish,
      });
      return { stop: Speech.stop };
    },
    removeClip: deleteAudio,
  }));
  const captureTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const voiceGeneration = useRef(0);
  const startingCapture = useRef(false);
  const voiceAbort = useRef<AbortController | null>(null);
  const realtimeLevel = useRef(0);
  const state = commands?.project(events) ?? null;
  const previous = lastSet(state);
  const prior = previous ? metricsInUnit(previous.record, preferences?.weightUnit ?? 'kg') : undefined;
  const priorFor = (intent: Intent) => intent.kind === 'log' && intent.exercise &&
    intent.exercise.id !== state?.activeBlock?.exercise_id ? undefined : prior;
  const endpoint = process.env.EXPO_PUBLIC_VOICE_PROXY_URL?.trim() ||
    (Platform.OS === 'web' ? globalThis.location?.origin ?? '' : '');
  const cloudIssue = cloudVoiceIssue(endpoint, proxyStatus);
  const settings: CloudSettings | null = cloud && endpoint && proxyStatus !== 'not-configured' ? { endpoint } : null;
  useEffect(() => () => { conversation.close(); speechRequest.current?.abort(); }, [conversation]);

  useEffect(() => {
    let active = true;
    void loadPreferences().then(value => {
      if (active) {
        feedbackEnabled.current = value.feedbackEnabled;
        setOnboardingSound(value.feedbackEnabled);
        setPreferences(value);
      }
    }).catch(() => {
      if (active) {
        setPreferences({ ...defaultPreferences });
        setPreferenceError('Preferences could not be loaded. You can retry saving them.');
      }
    });
    return () => { active = false; };
  }, []);

  async function updatePreferences(patch: Partial<Preferences>) {
    const next = { ...(preferences ?? defaultPreferences), ...patch };
    try {
      await savePreferences(next);
      feedbackEnabled.current = next.feedbackEnabled;
      setOnboardingSound(next.feedbackEnabled);
      setPreferences(next);
      setPreferenceError('');
      return true;
    } catch {
      setPreferenceError('Could not save preferences on this device. Please try again.');
      return false;
    }
  }

  useEffect(() => {
    let active = true;
    void loadWakePhrase().then(value => {
      if (!active || !value) return;
      const phrase = normalizeWakePhrase(value);
      setWakePhrase(phrase);
      setWakeInput(phrase);
    }).catch(() => {}).finally(() => { if (active) setWakeReady(true); });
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
    let unsubscribe: (() => void) | undefined;
    openStore().then(async repository => {
      if (!active) return;
      unsubscribe = repository.subscribeToRemoteWrites(() => {
        void repository.listEvents().then(saved => { if (active) setEvents(saved); }).catch(() => {});
      });
      const savedRest = await loadRestDeadline().catch(() => null);
      const saved = await repository.listEvents();
      if (!active) return;
      const commands = makeWorkoutCommands(repository, {
        uuid: randomUUID, now: () => new Date().toISOString(),
        timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      restoreRest(savedRest, commands.project(saved));
      setWorkout({ store: repository, commands });
      setEvents(saved);
      setStatus('Ready.');
    }).catch(error => { if (active) setStatus(message(error)); });
    return () => {
      active = false;
      unsubscribe?.();
      voiceAbort.current?.abort();
      clearTimeout(captureTimeout.current);
      void capture.current?.stop(true).catch(() => {});
      void localContinuous.current?.stop().catch(() => {});
      realtime.current?.stop(true);
      cancelQueuedFeedback();
      void feedback.stop();
    };
  }, [cancelQueuedFeedback, feedback, restoreRest]);

  function stopFeedback() {
    cancelQueuedFeedback();
    speechRequest.current?.abort();
    speechRequest.current = null;
    speechPrompt.current = undefined;
    tone.stop();
    return feedback.stop();
  }

  function playFeedback(response: VoiceFeedback, options?: FeedbackSpeechOptions) {
    if (!feedbackEnabled.current) return;
    if (response.kind === 'tone') {
      const stopped = stopFeedback();
      const version = feedbackVersion.current;
      void stopped.then(() => {
        if (version !== feedbackVersion.current || !feedbackEnabled.current) return;
        const listening = !!(localContinuous.current || realtime.current);
        return tone.play(listening, () => { if (listening) echoGuard.current.played(); });
      }).catch(() => {});
    } else {
      void speak(response.text, options);
    }
  }

  function speak(text: string, options?: FeedbackSpeechOptions) {
    void stopFeedback();
    if (!feedbackEnabled.current) return;
    speechPrompt.current = text;
    const request = new AbortController();
    speechRequest.current = request;
    const timeout = setTimeout(() => request.abort(), 12_000);
    return feedback.speak(text, settings
      ? () => synthesize(settings, text, preferences?.cloudVoiceId, request.signal)
      : undefined, options).finally(() => {
      clearTimeout(timeout);
      if (speechRequest.current === request) speechRequest.current = null;
    });
  }

  function isFeedbackPlaying() { return feedback.isPlaying() || echoGuard.current.blocksRecognition(); }

  function acceptConversationSpeech(text: string, isFinal: boolean) {
    if (echoGuard.current.blocksRecognition()) return false;
    if (feedback.isPlaying() || speechRequest.current) {
      return conversation.partial(text, speechPrompt.current, () => { void stopFeedback(); });
    }
    if (!isFinal) conversation.partial(text, undefined, () => {});
    return true;
  }

  async function previewCloudVoice(voiceId: CloudVoiceId | null) {
    if (!settings) throw new Error(cloudIssue ?? 'Enable ElevenLabs in Settings to preview a cloud voice.');
    void stopFeedback();
    const request = new AbortController();
    speechRequest.current = request;
    const text = 'Nice work. Ready when you are.';
    speechPrompt.current = text;
    const timeout = setTimeout(() => request.abort(), 15_000);
    try {
      const uri = await synthesize(settings, text, voiceId, request.signal);
      if (request.signal.aborted) { deleteAudio(uri); return; }
      await feedback.speak(text, async () => uri);
    } catch (error) {
      if (speechRequest.current === request) throw error;
    } finally {
      clearTimeout(timeout);
      if (speechRequest.current === request) speechRequest.current = null;
    }
  }

  async function saveIntent(intent: Intent, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed', autoListen = true) {
    if (!workout) return;
    const next = await commitCommand(workout.store, workout.commands, intent, source, review);
    const projection = workout.commands.project(next);
    if (autoListen && shouldAutoListen(handsFree, state, projection)) autoListenPending.current = true;
    setEvents(next);
    rest.afterCommit(next[next.length - 1], projection, preferences?.restSeconds ?? defaultPreferences.restSeconds);
    return projection;
  }

  async function commit(command: Parsed, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed') {
    if (!workout) return;
    await saveIntent(command.intent, source, review);
    const saved = review === 'check_me' ? 'Saved · check me' : 'Saved on this device.';
    setStatus(saved);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(saved);
  }

  async function handle(result: Transcript, source: InputSource) {
    const pending = pendingCommand.current;
    setTranscript(result.text);
    const confirmationHint = conversation.isActive()
      ? 'Say “confirm” to save, or “discard” to cancel.'
      : 'Type yes or no, or tap Confirm or Discard.';
    if (pending && (source === 'manual' || pending.source === 'voice')) {
      const reply = confirmationReply(source === 'voice' ? (afterWakePhrase(result, wakePhrase) ?? result).text : result.text);
      if (!reply) {
        setStatus(confirmationHint);
        if (source === 'voice') playFeedback(voiceFeedback.confirmationReply);
        return;
      }
      setPending(null);
      pendingCommand.current = null;
      if (reply === 'confirm') {
        await playSavedFeedback(() => commit(pending.command, pending.source, 'confirmed'), playFeedback, 'confirmed');
      } else setStatus('Command discarded.');
      return;
    }
    const outcome = parseCommandResult(result, exercises, preferences?.weightUnit ?? 'kg', prior);
    if (outcome && 'multipleSets' in outcome) {
      setParsed(null);
      const prompt = 'What were the reps and weight for one set? Log each set separately.';
      setStatus(prompt);
      if (source === 'voice') void speak(prompt);
      return;
    }
    if (outcome && 'options' in outcome) {
      setParsed(null);
      const prompt = `Which exercise? Try “start” followed by one of: ${outcome.options.map(exercise => exercise.name).join(', ')}.`;
      setStatus(prompt);
      if (source === 'voice') playFeedback(voiceFeedback.exerciseChoice);
      return;
    }
    const command = outcome;
    setParsed(command ? { command, source } : null);
    if (!command) {
      setStatus(`Command not recognized. ${hint}`);
      if (source === 'voice') playFeedback(voiceFeedback.reask);
      return;
    }
    if (source === 'manual' && !command.inferredCorrection && !command.exerciseNeedsConfirmation) {
      return playSavedFeedback(() => commit(command, source, 'confirmed'), playFeedback, 'confirmed');
    }
    const decision = decideTranscript(command, result, priorFor(command.intent));
    if (decision === 'reask') {
      setStatus('I’m not sure about the numbers. Please say the command again.');
      if (source === 'voice') playFeedback(voiceFeedback.reask);
    } else if (decision === 'confirm') {
      pendingCommand.current = { command, source };
      setPending(pendingCommand.current);
      setStatus('Check the command before it is saved.');
      if (source === 'voice') playFeedback(voiceFeedback.confirm(describe(command.intent)));
    } else {
      const review = decision === 'check_me' ? 'check_me' : 'unreviewed';
      await playSavedFeedback(() => commit(command, source, review), playFeedback, review);
    }
  }

  useEffect(() => {
    latestVoiceHandler.current = result => handle(result, 'voice');
  });

  async function stopVoice() {
    setListeningSessionStarted(false);
    if (localContinuous.current) { await endVoice(false); return; }
    if (realtime.current) {
      await realtime.current.stop();
      return;
    }
    const session = capture.current;
    if (!session) return;
    capture.current = null;
    const generation = voiceGeneration.current;
    clearTimeout(captureTimeout.current);
    setPhase('busy');
    setStatus('Processing command…');
    try {
      const result = await session.stop();
      if (generation !== voiceGeneration.current) return;
      if (result) await handle(result, 'voice');
      else setStatus('No speech recognized. Try again or type a command.');
    } catch (error) {
      if (generation === voiceGeneration.current) setStatus(message(error));
    } finally {
      if (generation === voiceGeneration.current) { setPhase('idle'); busy.current = false; }
    }
  }

  async function endVoice(discardVoiceConfirmation = true) {
    autoListenPending.current = false;
    setListeningSessionStarted(false);
    conversation.close();
    const generation = ++voiceGeneration.current;
    if (discardVoiceConfirmation && pendingCommand.current?.source === 'voice') {
      pendingCommand.current = null;
      setPending(null);
    }
    clearTimeout(captureTimeout.current);
    const stoppedFeedback = stopFeedback();
    voiceAbort.current?.abort();
    const session = capture.current;
    capture.current = null;
    const realtimeSession = realtime.current;
    realtime.current = null;
    const localSession = localContinuous.current;
    localContinuous.current = null;
    realtimeLevel.current = 0;
    busy.current = true;
    setPhase('busy');
    try { await Promise.all([stoppedFeedback, session?.stop(true), realtimeSession?.stop(true), localSession?.stop()]); } catch { /* Closing cancels an unsaved utterance. */ }
    finally {
      if (generation === voiceGeneration.current && !startingCapture.current) {
        tone.release();
        busy.current = false;
        setPhase('idle');
        setStatus(discardVoiceConfirmation ? 'Voice session closed. Your saved sets are still here.' : 'Microphone off.');
      }
    }
  }

  async function listenRealtime(cloudSettings: CloudSettings, generation: number, continuous: boolean) {
    let received = false;
    const connectedAt = Date.now();
    const session = await startRealtime(cloudSettings, {
      continuous,
      isFeedbackPlaying: continuous ? () => echoGuard.current.blocksRecognition() : undefined,
      keyterms: realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id),
      signal: voiceAbort.current?.signal,
      onLevel(level) { realtimeLevel.current = level; },
      onPartial(text) {
        if (generation !== voiceGeneration.current) return;
        if (continuous && !acceptConversationSpeech(text, false)) return;
        if (!continuous || conversation.isActive() || afterWakePhrase({ text }, wakePhrase)) setTranscript(text);
      },
      onFinal(result) {
        if (generation !== voiceGeneration.current) return;
        if (continuous ? !acceptConversationSpeech(result.text, true) : isFeedbackPlaying()) return;
        if (continuous && busy.current) return;
        const command = continuous ? conversation.final(result, wakePhrase) : result;
        if (!command) return;
        received = true;
        busy.current = true;
        if (!continuous) setPhase('busy');
        void latestVoiceHandler.current?.(command).catch(error => setStatus(message(error))).finally(() => {
          busy.current = false;
          if (!continuous) setPhase('idle');
        });
      },
      onEnd(error) {
        if (generation !== voiceGeneration.current) return;
        realtime.current = null;
        if (shouldRenewSession(error, continuous, connectedAt) && !voiceAbort.current?.signal.aborted) {
          busy.current = true;
          setPhase('starting');
          setStatus('Renewing hands-free listening…');
          void listenRealtime(cloudSettings, generation, true).catch(error => {
            if (generation !== voiceGeneration.current) return;
            tone.release();
            setListeningSessionStarted(false);
            conversation.close();
            busy.current = false;
            setPhase('idle');
            setStatus(message(error));
          });
          return;
        }
        setListeningSessionStarted(false);
        conversation.close();
        if (continuous) tone.release();
        if (!continuous && received) return;
        busy.current = false;
        setPhase('idle');
        setStatus(error ? error.message : continuous ? 'Hands-free listening stopped.' : 'No speech recognized. Try again or type a command.');
      },
    });
    if (generation !== voiceGeneration.current) { await session.stop(true); return; }
    realtime.current = session;
    setPhase('recording');
    if (continuous) busy.current = false;
    setStatus(continuous ? `Listening for “${wakePhrase}”…` : 'Listening… pauses end the command.');
  }

  async function startVoice(continuous = handsFree) {
    if (busy.current || !commands || pending || localContinuous.current || realtime.current || capture.current) return;
    if (feedbackEnabled.current) tone.prepare();
    const generation = ++voiceGeneration.current;
    voiceAbort.current = new AbortController();
    setListeningSessionStarted(continuous);
    startingCapture.current = true;
    busy.current = true;
    setPhase('starting');
    setTranscript('');
    setParsed(null);
    setStatus('Starting microphone…');
    try {
      await stopFeedback();
      if (generation !== voiceGeneration.current) return;
      if (continuous) {
        if (Platform.OS === 'ios') {
          const permission = await readVoicePermission('microphone');
          const result = permission.status === 'undetermined' ? await readVoicePermission('microphone', true) : permission;
          if (generation !== voiceGeneration.current) return;
          if (result.status !== 'granted') throw new Error('Microphone access is unavailable. Allow it in Settings, or type a command.');
        }
        const signal = voiceAbort.current.signal;
        let ended = false;
        const session = await createLocalContinuousRecognizer({
          wakePhrase, keyterms: realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id),
          silenceMs: voiceSilenceMs, signal,
          conversation: {
            acceptSpeech: acceptConversationSpeech,
            command: result => busy.current ? null : conversation.final(result, wakePhrase),
          },
          onCommand(result) {
            if (generation !== voiceGeneration.current || busy.current) return;
            busy.current = true;
            void latestVoiceHandler.current?.(result).catch(error => setStatus(message(error))).finally(() => {
              if (generation === voiceGeneration.current) busy.current = false;
            });
          },
        }).start({
          saveAudio: false,
          onTranscript() {},
          onEnd() {
            ended = true;
            if (generation !== voiceGeneration.current) return;
            localContinuous.current = null;
            conversation.close();
            tone.release();
            setListeningSessionStarted(false);
            busy.current = false;
            setPhase('idle');
            setStatus('Microphone listening stopped. Restart Voice or type a command.');
          },
        }).catch(() => null);
        if (generation !== voiceGeneration.current) { await session?.stop(); return; }
        if (session && !ended) {
          localContinuous.current = session;
          setPhase('recording');
          setStatus(`Listening on device for “${wakePhrase}”…`);
          busy.current = false;
        } else if (settings && supportsPcm()) {
          await listenRealtime(settings, generation, continuous);
        } else {
          throw new Error(cloud && cloudIssue
            ? `On-device hands-free listening is unavailable. ${cloudIssue} You can still type a command.`
            : 'Hands-free listening is unavailable. Check microphone permission and on-device speech support, or type a command.');
        }
        return;
      }
      await mixAudio();
      if (generation !== voiceGeneration.current) return;
      const recognizer = new FallbackRecognizer(
        localRecognizer, {
          async start() {
            const permission = await requestRecordingPermissionsAsync();
            if (!permission.granted) throw new Error('Microphone permission was denied. You can still type a command.');
            await mixAudio(true);
            try {
              await recorder.prepareToRecordAsync();
              recorder.record();
              allowRecordingHaptics();
            } catch (error) {
              await mixAudio().catch(() => {});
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
                  await mixAudio().catch(() => {});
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
          const command = parseCommandResult(result, exercises, preferences?.weightUnit ?? 'kg', prior);
          return !!command && 'intent' in command && decideTranscript(command, result, priorFor(command.intent)) === 'reask';
        },
        false,
      );
      const session = await recognizer.start({ saveAudio: !!settings,
        keyterms: realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id),
        onTranscript: text => { if (generation === voiceGeneration.current) setTranscript(text); },
        onEnd: () => { if (generation === voiceGeneration.current) void stopVoice(); } });
      if (generation !== voiceGeneration.current) { await session?.stop(true); return; }
      capture.current = session;
      if (!capture.current) throw new Error(cloud && cloudIssue
        ? `On-device recognition is unavailable. ${cloudIssue} You can still type a command.`
        : 'On-device recognition is unavailable. Type a command or enable ElevenLabs in Settings.');
      setPhase('recording');
      setStatus('Listening… tap Stop if the microphone does not stop automatically.');
      captureTimeout.current = setTimeout(() => { void stopVoice(); }, 12_000);
    } catch (error) {
      if (generation !== voiceGeneration.current) return;
      setListeningSessionStarted(false);
      setStatus(error instanceof Error && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name)
        ? 'Microphone access was denied. Allow it in your browser settings, or type a command.' : message(error));
      setPhase('idle');
      busy.current = false;
    } finally {
      startingCapture.current = false;
      if (generation !== voiceGeneration.current) { tone.release(); setPhase('idle'); busy.current = false; }
    }
  }

  async function startWorkoutIfNeeded() {
    if (!workout) return null;
    const saved = await workout.store.listEvents();
    const latest = workout.commands.project(saved);
    if (latest && latest.workout.status === 'active' && !latest.archived) return latest;
    return await saveIntent({ kind: 'start' }, 'manual', 'unreviewed', false) ?? null;
  }

  async function submit(text = input) {
    if (!commands || !text.trim() || busy.current) return;
    if (feedbackEnabled.current) tone.prepare();
    busy.current = true;
    setPhase('busy');
    void stopFeedback();
    try {
      await handle({ text: text.trim() }, 'manual');
      setInput('');
    } catch (error) {
      setStatus(message(error));
    } finally {
      busy.current = false;
      setPhase(realtime.current || localContinuous.current ? 'recording' : 'idle');
    }
  }

  async function submitIntent(intent: Intent) {
    if (!workout || busy.current || pending) return false;
    busy.current = true;
    setPhase('busy');
    void stopFeedback();
    try {
      setTranscript(describe(intent));
      setParsed({ command: { intent, confidence: {} }, source: 'manual' });
      await saveIntent(intent, 'manual', 'confirmed');
      setStatus('Saved on this device.');
      return true;
    } catch (error) { setStatus(message(error)); return false; }
    finally { busy.current = false; setPhase(realtime.current || localContinuous.current ? 'recording' : 'idle'); }
  }

  async function accept() {
    if (!pending || busy.current) return;
    if (feedbackEnabled.current) tone.prepare();
    busy.current = true;
    setPhase('busy');
    void stopFeedback();
    setPending(null);
    pendingCommand.current = null;
    try {
      await playSavedFeedback(() => commit(pending.command, pending.source, 'confirmed'), playFeedback, 'confirmed');
    } catch (error) {
      setStatus(message(error));
      return false;
    } finally {
      busy.current = false;
      setPhase(realtime.current || localContinuous.current ? 'recording' : 'idle');
    }
  }

  const activationRequired = shouldRequireActivation(Platform.OS, process.env.EXPO_PUBLIC_ACTIVATION_API_URL);
  const workoutAccess = canOpenWorkout(preferences, activationRequired);
  useEffect(() => {
    if (!autoListenPending.current || !workoutAccess || !wakeReady || busy.current || pending || phase !== 'idle') return;
    const start = setTimeout(() => {
      if (!autoListenPending.current || busy.current) return;
      autoListenPending.current = false;
      if (handsFree) void startVoice(true);
    }, 0);
    return () => clearTimeout(start);
  });
  useWorkoutNative({
    state, phase, listeningSessionStarted, weightUnit: preferences?.weightUnit ?? 'kg',
    shortcutReady: Boolean(workout && workoutAccess && wakeReady),
    shortcutBlockedByActivation: activationRequired && preferences?.activated === false,
    stopListening: endVoice,
    stopFeedback,
    async onStartWorkoutIntent() {
      if (!workout || !workoutAccess || busy.current || pending) return;
      try { if (!await startWorkoutIfNeeded()) return; }
      catch (error) { setStatus(message(error)); return; }
      if (listeningSessionStarted) { openVoice?.(); return; }
      openVoice?.();
      if (handsFree) await startVoice(true);
    },
    async onBackgroundWorkoutIntent(prepare, complete) {
      if (!workout || !workoutAccess || busy.current || pending || capture.current) { await complete(false); return; }
      await startBackgroundWorkout({
        weightUnit: preferences?.weightUnit ?? 'kg',
        startWorkout: startWorkoutIfNeeded, prepare, complete,
        isRecording: () => Boolean(realtime.current || localContinuous.current),
        async startRecording() { if (handsFree) await startVoice(true); },
        stopRecording: endVoice,
      });
    },
  });

  return {
    state, events, status, input, setInput, transcript, phase, pending: pending ? describe(pending.command.intent) : null,
    parsed: parsed ? describe(parsed.command.intent) + confidenceLabel(parsed.source, parsed.command.confidence) : null,
    preferences, preferenceError, updatePreferences, onboardingSound, setOnboardingSound,
    activationRequired,
    conversationActive, previewCloudVoice, stopVoicePreview: stopFeedback,
    restTimer: rest.timer, adjustRest: rest.adjust, skipRest: rest.skip,
    disabled: !commands || phase === 'starting' || phase === 'busy' || !!capture.current || !!pending,
    voiceDisabled: phase !== 'recording' && (!commands || phase !== 'idle' || !!pending),
    cloud, cloudIssue, handsFree, wakePhrase, wakeInput, setWakeInput,
    setCloud(value: boolean) { if (value) setProxyStatus(null); void updatePreferences({ cloud: value }); },
    setHandsFree(value: boolean) { void updatePreferences({ handsFree: value }); },
    toggleFeedback() {
      void stopFeedback();
      if (restChime.playing) restChime.pause();
      const enabled = !feedbackEnabled.current;
      feedbackEnabled.current = enabled;
      if (enabled) tone.prepare();
      void updatePreferences({ feedbackEnabled: enabled }).then(saved => {
        if (!saved) feedbackEnabled.current = preferences?.feedbackEnabled ?? true;
      });
    },
    async saveWake() {
      const phrase = normalizeWakePhrase(wakeInput);
      try { await saveWakePhrase(phrase); setWakePhrase(phrase); setWakeInput(phrase); setStatus('Wake phrase saved.'); }
      catch (error) { setStatus(message(error)); }
    },
    submit, submitIntent, accept, startVoice, stopVoice, endVoice,
    readMicLevel() {
      if (phase !== 'recording') return 0;
      if (realtime.current) return realtimeLevel.current;
      const db = recorder.getStatus().metering;
      return db === undefined ? 0 : Math.min(1, Math.pow(10, db / 20) * 7);
    },
    cancel() { void stopFeedback(); pendingCommand.current = null; setPending(null); setStatus('Command discarded.'); },
  };
}
