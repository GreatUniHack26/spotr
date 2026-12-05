import {
  defaultExerciseCatalogue, lastSet, makeWorkoutCommands, parseCommandResult,
  finishWorkout, discardWorkout, removeExercise, restoreWorkout, nextPlanDay, planDayChoice, renameWorkout, trainingFocus, savedPlans, savePlan, startPlanDay, restPrompt, routineConversation, routineRemovalReply,
  buildCoachHistory, coachTargetText, parseWorkingWeight, workingWeightText, workingWeightTooHigh,
  type CloudVoiceId, type Exercise, type Intent, type Parsed, type PlanDraft, type Projection, type Source, type Transcript, type WorkoutCommands, type WorkoutEvent, type WorkoutStore, type WorkingWeight, type RoutineRemoval, type WorkoutPlan,
} from '@spotr/domain';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { canOpenWorkout, defaultPreferences, shouldRequireActivation, type Preferences } from './ui/preferences';
import { feedback as hapticFeedback, setHapticsEnabled } from './ui/haptics';
import { continuousVoiceEntry, singleCommandTranscript } from './ui/voiceEntry';
import { isWakePhraseDraftValid } from './ui/wakePhraseDraft';
import { resolveDeviceVoiceIdentifier } from './ui/deviceVoice';
import type { VoiceCheckResult } from './voice/check';
import type { PermissionKind, VoicePermission } from './voice/permissions';
import { loadOnboardingStep, loadPreferences, loadRestDeadline, loadWorkingWeights, saveOnboardingStep, savePreferences, saveWorkingWeights } from './ui/storage';
import { describeWorkingWeightConfirmation, recordWorkingWeight, replaceWorkingWeight, undoWorkingWeight, workingWeightFor,
  type SavedWorkingWeight, type SavedWorkingWeights, type WorkingWeightConfirmation } from './ui/workingWeight';
import { useRestTimer } from './ui/useRestTimer';
import { openStore } from './data';
import { commitCommand, setActiveExerciseRest } from './data/commands';
import { useWorkoutNative } from './native/useWorkoutNative';
import { startBackgroundWorkout } from './native/backgroundWorkoutStart';
import { duckAudio, mixAudio } from './voice/audioMode';
import { decideTranscript } from './voice/confidence';
import { createConversation, isLikelyEcho, isUnexpectedPromptEcho, stripPromptEcho } from './voice/conversation';
import { deleteAudio, getProxyStatus, synthesize, synthesizePhrase, transcribeAudio, understandCommand, warmPhrases, type CloudSettings } from './voice/elevenlabs';
import { questionText, recentWorkouts, workoutContext } from './voice/understand';
import {
  createFeedbackEchoGuard, createVoiceFeedback, localWebVoice, playSavedFeedback, voiceFeedback, watchClipStatus,
  type FeedbackSpeechOptions, type VoiceFeedback,
} from './voice/feedback';
import { realtimeKeyterms } from './voice/keyterms';
import { localRecognizer } from './voice/local';
import { createLocalContinuousRecognizer } from './voice/local-continuous';
import { readVoicePermission } from './voice/permissions';
import { cloudVoiceIssue, confidenceLabel, type InputSource, type ProxyStatus } from './voice/presentation';
import { FallbackRecognizer, type Capture } from './voice/recognizer';
import { voiceSilenceMs, type RealtimeSession } from './voice/realtime';
import { allowRecordingHaptics } from './voice/recordingHaptics';
import { loadWakePhrase, saveWakePhrase } from './voice/settings';
import { afterWakePhrase, commandTranscript, defaultWakePhrase, normalizeWakePhrase } from './voice/wake';
import { canFinishWhileListening, confirmationReply, nextExerciseCue, withoutSetChatter, workoutDone, shouldAutoListen, voiceCaptureFallback } from './voice/session';
import { useFeedbackTone } from './voice/useFeedbackTone';
import { closestExercise, customExercise, knownExercises, newExerciseName, sameName } from './voice/customExercise';
import { voiceLog } from './voice/debugLog';
import { workoutAnswer } from './voice/questions';
import { draftCommand, draftMs, exerciseNamed, fillDraft, nextSlot, slotQuestions, weightWithoutReps, type SetDraft, type Slot } from './voice/missingSet';
import { commandDiscarded, greeting, workoutConversation } from './workoutConversation';
import { commandMetricContext } from './workoutPresentation';

const hint = 'Try “start bench press”, “60 kg for 8”, “that was 7 reps”, “same again”, or “undo”.';
type Pending = { source: InputSource } & ({ command: Parsed } | { workingWeight: WorkingWeightConfirmation });
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
const removalTimeoutMs = 60_000;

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

/** An active workout untouched this long is finished when a new one is started. */
const staleWorkoutMs = 3 * 60 * 60 * 1000;

/**
 * Spoken answers stay short: at most two sentences and 45 words. A first sentence that only
 * restates the problem ("The cable station is taken.") is dropped so the advice survives.
 */
function shortReply(text: string) {
  let sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*/g)?.map(part => part.trim()) ?? [text];
  if (sentences.length > 1 && /\b(?:is|are) (?:taken|busy|full|occupied|in use)\b/i.test(sentences[0]) && sentences[0].split(' ').length < 12) {
    sentences = sentences.slice(1);
  }
  return sentences.slice(0, 2).join(' ').split(' ').slice(0, 45).join(' ');
}

/** What Spotr says most; cached on disk per voice so it plays without a network round trip. */
const fixedPhrases: ReadonlySet<string> = new Set([
  greeting, ...Object.values(slotQuestions), voiceFeedback.reask.text, voiceFeedback.confirmationReply.text,
]);

export function useWorkoutController(openVoice?: () => void) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [onboardingStep, setOnboardingStep] = useState(1);
  const rememberOnboardingStep = useCallback((step: number) => {
    setOnboardingStep(step);
    return saveOnboardingStep(step);
  }, []);
  const [preferenceError, setPreferenceError] = useState('');
  const feedbackEnabled = useRef(true);
  const [onboardingSound, setOnboardingSound] = useState(true);
  const [onboardingVoiceCheck, setOnboardingVoiceCheck] = useState<VoiceCheckResult | null>(null);
  const [onboardingPermissions, setOnboardingPermissions] = useState<Partial<Record<PermissionKind, VoicePermission>>>({});
  const [workout, setWorkout] = useState<{ store: WorkoutStore; commands: WorkoutCommands } | null>(null);
  const commands = workout?.commands;
  const [events, setEvents] = useState<WorkoutEvent[]>([]);
  /** The catalogue plus exercises created by saying a new name. */
  const exercises = useMemo(() => knownExercises(defaultExerciseCatalogue, events), [events]);
  const [historyError, setHistoryError] = useState('');
  const [status, setStatus] = useState('Getting your workout ready…');
  const [savedWorkingWeights, setSavedWorkingWeights] = useState<SavedWorkingWeights>([]);
  const [input, setInput] = useState('');
  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingCommand = useRef<typeof pending>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'busy'>('idle');
  const [listeningSessionStarted, setListeningSessionStarted] = useState(false);
  const [cloudWakeListening, setCloudWakeListening] = useState(false);
  const [conversationActive, setConversationActive] = useState(false);
  /** False while the mic is down and retrying (shown on the lock screen). */
  const [micUp, setMicUp] = useState(true);
  /** "Spotter" on its own: a beep so the user knows Spotr is listening. */
  const wakeCue = useRef(() => {});
  const [conversation] = useState(() => createConversation(active => {
    setConversationActive(active);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(active
      ? 'Conversation active. Speak without the wake phrase.' : 'Conversation ended. Say the wake phrase to start again.');
  }, () => wakeCue.current()));
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  // Cloud voice (ElevenLabs speech and Claude command reading) is on unless switched off in Settings.
  const [cloud, setCloudEnabled] = useState(true);
  /** Tester token field kept for the Settings screen; the tryspotr.com proxy doesn't need one. */
  const [token, setToken] = useState('');
  /** Hands-free listening is always on; the setting was removed. */
  const handsFree = true;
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
  /** What Spotr last said and when it should have finished saying it (see acceptConversationSpeech). */
  const spokenUntil = useRef({ text: '', end: 0 });
  const planDraft = useRef<PlanDraft | null>(null);
  /** When Spotr asked "What are we training today?"; the next voice command may name the day. */
  const awaitingDay = useRef(0);
  /** A set said with a piece missing; Spotr asked for that piece. */
  const setDraft = useRef<SetDraft | null>(null);
  /** Words Claude couldn't act on yet; joined with the next sentence ("I did" … "85 for six"). */
  const pendingFragment = useRef<{ text: string; at: number } | null>(null);
  /** Set while a voice command replaces the workout, so listening isn't stopped by the switch. */
  const switchingWorkoutUntil = useRef(0);
  const coachFocus = useRef<Exercise | undefined>(undefined);
  const routinePreview = useRef<WorkoutPlan | null>(null);
  const routineRemoval = useRef<{ request: RoutineRemoval; source: InputSource; deadline: number } | null>(null);
  const removalTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
  const streamId = state?.streamId;
  const weightUnit = preferences?.weightUnit ?? 'kg';
  const workingWeight = workingWeightFor(savedWorkingWeights, state?.activeBlock?.id, state?.blocks);
  const coachHistory = useMemo(() => buildCoachHistory(events, streamId), [events, streamId]);
  const currentHistory = useMemo(() => workingWeight ? buildCoachHistory(events) : coachHistory, [workingWeight, events, coachHistory]);
  const exerciseFor = (block: NonNullable<Projection['activeBlock']>) =>
    exercises.find(candidate => candidate.id === block.exercise_id) ??
      { id: block.exercise_id, name: block.exercise_name, category: block.category };
  const targetText = (projection: Projection | null, history = coachHistory, selectedWeight?: WorkingWeight) => {
    const block = projection?.activeBlock;
    if (!block) return '';
    const exercise = exerciseFor(block);
    return selectedWeight ? workingWeightText(exercise, selectedWeight, history, weightUnit) : coachTargetText(exercise, history, weightUnit);
  };
  const activeTarget = targetText(state, currentHistory, workingWeight ?? undefined);
  const plans = useMemo(() => savedPlans(events).map(plan => ({ ...plan, nextDay: nextPlanDay(plan, events) })), [events]);
  const previous = lastSet(state);
  const { canonical: prior, preferred: parsePrior } = commandMetricContext(previous?.record, preferences?.weightUnit ?? 'kg');
  const priorFor = (intent: Intent) => intent.kind === 'log' && intent.exercise &&
    intent.exercise.id !== state?.activeBlock?.exercise_id ? undefined : prior;
  function prepareSingleCommand(result: Transcript) {
    return singleCommandTranscript(result, wakePhrase,
      candidate => parseCommandResult(candidate, exercises, weightUnit, parsePrior));
  }
  const endpoint = process.env.EXPO_PUBLIC_VOICE_PROXY_URL?.trim() ||
    (Platform.OS === 'web' ? globalThis.location?.origin ?? '' : '');
  const cloudIssue = cloudVoiceIssue(endpoint, proxyStatus);
  const settings: CloudSettings | null = cloud && endpoint && proxyStatus !== 'not-configured' ? { endpoint } : null;
  useEffect(() => () => { conversation.close(); speechRequest.current?.abort(); }, [conversation]);
  useEffect(() => { setHapticsEnabled(preferences?.hapticsEnabled ?? true); }, [preferences?.hapticsEnabled]);
  useEffect(() => { if (phase === 'recording') hapticFeedback('start'); }, [phase]);

  useEffect(() => {
    let active = true;
    void loadWorkingWeights().then(value => { if (active) setSavedWorkingWeights(value); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([loadPreferences(), loadOnboardingStep().catch(() => 1)]).then(([value, step]) => {
      if (active) {
        setOnboardingStep(step);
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
      if (typeof patch.feedbackEnabled === 'boolean') setOnboardingSound(patch.feedbackEnabled);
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
    }).catch(error => { if (active) { setHistoryError(message(error)); setStatus(message(error)); } });
    return () => {
      active = false;
      unsubscribe?.();
      voiceAbort.current?.abort();
      clearTimeout(captureTimeout.current);
      clearTimeout(removalTimeout.current);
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

  function speak(text: string, options: FeedbackSpeechOptions = { voiceIdentifier: preferences?.deviceVoiceIdentifier }) {
    // About 2.6 words a second, plus time to fetch and start the clip.
    spokenUntil.current = { text, end: Date.now() + 1500 + text.split(/\s+/).length * 380 };
    voiceLog('speak', { text: text.slice(0, 60), enabled: feedbackEnabled.current, cloud: !!settings });
    void stopFeedback();
    if (!feedbackEnabled.current) return;
    speechPrompt.current = text;
    // A question opens a short window for the answer without "Hey Spotr".
    if (/\?\s*$/.test(text)) conversation.expectReply();
    const request = new AbortController();
    speechRequest.current = request;
    const timeout = setTimeout(() => request.abort(), 12_000);
    return feedback.speak(text, settings
      ? () => synthesizePhrase(settings, text, fixedPhrases, preferences?.cloudVoiceId, request.signal)
      : undefined, options).finally(() => {
      clearTimeout(timeout);
      if (speechRequest.current === request) speechRequest.current = null;
    });
  }

  function acceptConversationSpeech(text: string, isFinal: boolean) {
    if (echoGuard.current.blocksRecognition()) return false;
    // The mic is ignored while Spotr is talking (no barge-in), so its own voice can never
    // be logged as a set. The prompt-echo check then covers recognition that lags behind.
    // isPlaying() goes false when the app is backgrounded even though the audio keeps playing,
    // so the clip's own state and an estimate of how long the sentence takes are checked too.
    if (feedback.isPlaying() || speechRequest.current || spoken.playing || Date.now() < spokenUntil.current.end) return false;
    const recentPrompt = feedback.echoPrompt() ?? (Date.now() < spokenUntil.current.end + 6000 ? spokenUntil.current.text : undefined);
    const awaitingConfirmation = pendingCommand.current?.source === 'voice';
    if (recentPrompt && (isUnexpectedPromptEcho(text, recentPrompt, awaitingConfirmation) || isLikelyEcho(text, recentPrompt))) return false;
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
    rest.afterCommit(next[next.length - 1], projection);
    hapticFeedback(intent.kind === 'log' || intent.kind === 'same' ? 'success' : 'selection');
    return { next, projection };
  }

  async function commit(command: Parsed, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed') {
    if (!workout) return false;
    const restored = undoWorkingWeight(command.intent, workingWeight, state?.activeBlock?.id, state?.lastCommandId);
    if (restored !== undefined && workingWeight) {
      await persistWorkingWeight(workingWeight.blockId, restored);
      const reply = 'Working weight change undone.';
      setStatus(reply);
      if (source === 'voice') void speak(reply);
      return true;
    }
    const saved = await saveIntent(command.intent, source, review);
    if (!saved) return false;
    const { next, projection } = saved;
    if (projection?.activeBlock?.id !== state?.activeBlock?.id) coachFocus.current = undefined;
    const resumedWeight = workingWeightFor(savedWorkingWeights, projection?.activeBlock?.id, projection?.blocks);
    const target = command.intent.kind === 'start' && command.intent.exercise && projection
      ? targetText(projection, buildCoachHistory(next, resumedWeight ? undefined : projection.streamId), resumedWeight ?? undefined) : '';
    const reply = target || (review === 'check_me' ? 'Saved · check me' : 'Saved on this device.');
    setStatus(reply);
    // Voice stays quiet: a saved command gets a beep, and the targets show on screen and the Live Activity.
    if (Platform.OS === 'ios' && source !== 'voice') AccessibilityInfo.announceForAccessibility(reply);
    const cue = source === 'voice' ? nextExerciseCue(command.intent, state, projection) : null;
    if (cue) { void speak(cue); return true; }
    return false;
  }

  async function commitWithFeedback(command: Parsed, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed') {
    let handled = false;
    await playSavedFeedback(async () => { handled = await commit(command, source, review); }, feedback => {
      if (!handled) playFeedback(feedback);
    }, review);
  }

  async function startSavedPlan(planId?: string, index?: number, label?: string) {
    if (!workout) return '';
    const saved = await workout.store.listEvents();
    const plans = savedPlans(saved);
    const plan = planId ? plans.find(candidate => candidate.id === planId) : plans[0];
    if (!plan) return 'No workout plan saved. Tell me what you’d like to train.';
    const day = index !== undefined ? plan.days[index] : label ?
      plan.days.find(candidate => candidate.dayName.toLowerCase() === label) : plan.days[nextPlanDay(plan, saved)];
    if (!day) return `“${plan.name}” has these days: ${plan.days.map(candidate => candidate.dayName).join(', ')}.`;
    const event = await startPlanDay(workout.store, saved, day, {
      uuid: randomUUID, now: new Date().toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    // Re-read: an empty workout started by Siri is archived before the plan day starts.
    const next = await workout.store.listEvents();
    const projection = workout.commands.project(next);
    if (shouldAutoListen(handsFree, state, projection)) autoListenPending.current = true;
    setEvents(next);
    coachFocus.current = undefined;
    const target = targetText(projection, buildCoachHistory(next, event.stream_id));
    return `Started ${day.name}.${target ? ` ${projection?.activeBlock?.exercise_name}: ${target}` : ''}`;
  }

  async function completeWorkout(source: Source, expectedStreamId?: string) {
    if (!workout) throw new Error('Workout history is not ready.');
    const listening = !!(localContinuous.current || realtime.current);
    if (listening) await endVoice('close', true);
    try {
      const saved = await workout.store.listEvents();
      const event = await finishWorkout(workout.store, saved, new Date().toISOString(), source, expectedStreamId);
      setEvents(latest => [...new Map([...saved, ...latest, event].map(entry => [entry.id, entry])).values()]);
      rest.skip();
      coachFocus.current = undefined;
      return 'Workout finished.';
    } finally {
      if (listening && source === 'voice') {
        busy.current = false;
        setPhase('idle');
      }
    }
  }

  async function persistWorkingWeight(blockId: string, weight: SavedWorkingWeight | null) {
    const next = replaceWorkingWeight(savedWorkingWeights, blockId, weight);
    await saveWorkingWeights(next);
    setSavedWorkingWeights(next);
  }

  async function applyWorkingWeight(weight: WorkingWeight & { blockId: string }, source: InputSource, history = buildCoachHistory(events)) {
    if (weight.blockId !== state?.activeBlock?.id || !state.lastCommandId) {
      setStatus('The exercise changed. Working weight not updated.');
      if (source === 'voice') void speak('The exercise changed. Working weight not updated.');
      return;
    }
    await persistWorkingWeight(workingWeight?.blockId ?? weight.blockId, recordWorkingWeight(weight, workingWeight, state.lastCommandId));
    const reply = targetText(state, history, weight);
    setStatus(reply);
    if (source === 'voice') void speak(reply);
  }

  async function confirmPending(entry: Pending) {
    if ('workingWeight' in entry) {
      await applyWorkingWeight(entry.workingWeight.weight, entry.source);
    } else {
      await commitWithFeedback(entry.command, entry.source, 'confirmed');
    }
  }

  async function persistRoutine(plan: WorkoutPlan, source: Source, id?: string, version?: string) {
    if (!workout) throw new Error('Routine storage is not ready.');
    const saved = await workout.store.listEvents();
    const prior = id ? savedPlans(saved).find(candidate => candidate.id === id) : undefined;
    if (id && (!prior || (version !== undefined && version !== prior.days.map(day => day.at_event_id).join(',')))) {
      throw new Error('This routine changed. Reopen it before saving.');
    }
    const created = await savePlan(workout.store, plan, randomUUID, source, prior, prior ? saved.length : undefined);
    setEvents([...saved, ...created]);
    return `${prior ? 'Updated' : 'Saved'} ${plan.name}.`;
  }

  function clearRoutineRemoval() {
    clearTimeout(removalTimeout.current);
    routineRemoval.current = null;
  }

  async function handle(transcript: Transcript, source: InputSource, wakeHandled = false) {
    voiceLog('handle', { source, wakeHandled, text: transcript.text.slice(0, 80) });
    const result = wakeHandled ? transcript : commandTranscript(transcript, source, wakePhrase);
    const pending = pendingCommand.current;
    setTranscript(result.text);
    if (source === 'voice' && workoutDone(result.text) && state?.workout.status === 'active') {
      // "Spotr, workout done": finish the workout and stop listening.
      setStatus(await completeWorkout('voice'));
      playFeedback(voiceFeedback.beep);
      return;
    }
    if (await answerGreeting(result.text, source)) return;
    if (await answerDraft(result.text, source)) return;
    const answer = workoutAnswer(result.text, state, exercises);
    if (answer) {
      setStatus(answer);
      if (source === 'voice') void speak(answer);
      return;
    }
    const confirmationHint = conversation.isActive()
      ? 'Say “confirm” to save, or “discard” to cancel.'
      : 'Type yes or no, or tap Confirm or Discard.';
    if (pending && (source === 'manual' || pending.source === 'voice')) {
      const reply = confirmationReply(result.text);
      if (!reply) {
        setStatus(confirmationHint);
        if (source === 'voice') playFeedback(voiceFeedback.confirmationReply);
        return;
      }
      setPending(null);
      pendingCommand.current = null;
      if (reply === 'confirm') await confirmPending(pending);
      else setStatus(commandDiscarded);
      return;
    }
    const newWeight = parseWorkingWeight(result.text, weightUnit, !!previous);
    if (newWeight) {
      setParsed(null);
      const block = state?.activeBlock;
      if (block && block.category === 'strength' && state.lastCommandId) {
        const history = buildCoachHistory(events);
        const weight = { ...newWeight, blockId: block.id };
        if (workingWeightTooHigh(exerciseFor(block), newWeight, history)) {
          const workingWeight = { weight, exercise: block.exercise_name };
          const prompt = describeWorkingWeightConfirmation(workingWeight);
          pendingCommand.current = { workingWeight, source };
          setPending(pendingCommand.current);
          setStatus(prompt);
          if (source === 'voice') void speak(`${prompt} ${confirmationHint}`);
        } else {
          await applyWorkingWeight(weight, source, history);
        }
        return;
      }
      const reply = block ? 'Working weights are only available for strength exercises.'
        : 'Start an exercise before setting its working weight.';
      setStatus(reply);
      if (source === 'voice') void speak(reply);
      return;
    }
    const removal = routineRemoval.current;
    const removalReply = removal && Date.now() < removal.deadline ? routineRemovalReply(result.text, removal.request) : null;
    if (removal && removalReply?.kind !== 'say') clearRoutineRemoval();
    const routine = removalReply ?? routineConversation(result.text, plans, exercises, routinePreview.current, !!planDraft.current);
    const turn = routine ? null : workoutConversation(result.text, planDraft.current, state?.activeBlock, coachFocus.current, coachHistory, weightUnit);
    if (turn?.discardedCommand) {
      setParsed(null);
      setStatus(turn.discardedCommand);
      if (source === 'voice') void speak(turn.discardedCommand);
      return;
    }
    // Coaching questions by voice get Claude, which knows the whole workout and the history.
    if (turn?.recommendation && source === 'voice' && settings && await claudeCommand(result.text)) return;
    if (turn?.recommendation) {
      const { recommendation } = turn;
      coachFocus.current = recommendation.focus;
      setParsed(null);
      setStatus(recommendation.reply);
      if (source === 'voice') void speak(recommendation.reply);
      return;
    }
    if (turn?.questionReply) {
      setParsed(null);
      setStatus(turn.questionReply);
      if (source === 'voice') void speak(turn.questionReply);
      return;
    }
    if (workout && (routine || turn)) {
      const plan = turn && 'plan' in turn ? turn.plan : null;
      const action = turn && 'action' in turn ? turn.action : null;
      setParsed(null);
      let reply: string;
      if (routine?.kind === 'say') {
        reply = routine.text;
      } else if (routine?.kind === 'preview') {
        planDraft.current = null;
        routinePreview.current = routine.plan;
        reply = routine.text;
      } else if (routine?.kind === 'save') {
        const editSource = removalReply && removal ? removal.source : source;
        reply = await persistRoutine(routine.plan, editSource, routine.prior?.id, routine.prior?.days.map(day => day.at_event_id).join(','));
        if (!routine.prior) routinePreview.current = null;
      } else if (routine?.kind === 'confirm') {
        routineRemoval.current = { request: routine, source, deadline: Date.now() + removalTimeoutMs };
        removalTimeout.current = setTimeout(() => {
          clearRoutineRemoval();
          setStatus(current => current === routine.text ? 'Routine edit expired.' : current);
        }, removalTimeoutMs);
        reply = routine.text;
      } else if (routine?.kind === 'discard') {
        reply = 'Routine edit canceled.';
      } else if (routine?.kind === 'cancel') {
        routinePreview.current = null;
        reply = 'Routine discarded.';
      } else if (plan?.kind === 'ask') {
        routinePreview.current = null;
        planDraft.current = plan.draft;
        reply = plan.prompt;
      } else if (plan?.kind === 'cancel') {
        planDraft.current = null;
        reply = 'Plan discarded.';
      } else if (plan?.kind === 'save') {
        planDraft.current = null;
        routinePreview.current = plan.plan;
        reply = restPrompt;
      } else {
        reply = action?.kind === 'start' ? await startSavedPlan(undefined, action.index, action.label) : await completeWorkout(source);
      }
      setStatus(reply);
      if (source === 'voice') replyQuietly(reply);
      return;
    }
    const plain = source === 'voice' ? withoutSetChatter(result.text) : result.text;
    const parseable = plain === result.text ? result : { ...result, text: plain, words: undefined };
    const outcome = parseCommandResult(parseable, exercises, preferences?.weightUnit ?? 'kg', prior);
    // Claude reads every voice command except a short, clean one the patterns fully read
    // ("bench 80 for 8"): longer sentences carry context the patterns would drop.
    const shortAndClean = !!outcome && 'intent' in outcome && plain.trim().split(/\s+/).length <= 6;
    if (source === 'voice' && !shortAndClean && !startsKnownExercise(result.text) && await claudeCommand(result.text)) {
      setParsed(null);
      return;
    }
    if (outcome && 'multipleSets' in outcome) {
      setParsed(null);
      const prompt = 'Reps and weight for that set?';
      setStatus(prompt);
      if (source === 'voice') void speak(prompt);
      return;
    }
    if (outcome && 'options' in outcome) {
      setParsed(null);
      const prompt = outcome.options.length
        ? `Which exercise? Try “start” followed by one of: ${outcome.options.map(exercise => exercise.name).join(', ')}.`
        : 'Which exercise? Give its full name with the set.';
      setStatus(prompt);
      if (source === 'voice') playFeedback(voiceFeedback.exerciseChoice);
      return;
    }
    const command = outcome?.intent.kind === 'log' && !outcome.intent.metrics.weight && workingWeight &&
      (!outcome.intent.exercise || outcome.intent.exercise.id === state?.activeBlock?.exercise_id)
      ? { ...outcome, intent: { ...outcome.intent, metrics: { ...outcome.intent.metrics, weight: workingWeight.weight } } } : outcome;
    if (source === 'voice' && askForMissing(command, result.text)) { setParsed(null); return; }
    setParsed(command ? { command, source } : null);
    if (!command && await startNewExercise(result.text, source)) return;
    if (!command) {
      setStatus(`Command not recognized. ${hint}`);
      if (source === 'voice') playFeedback(voiceFeedback.reask);
      return;
    }
    if (source === 'manual' && !command.inferredCorrection && !command.exerciseNeedsConfirmation) {
      return commitWithFeedback(command, source, 'confirmed');
    }
    const decision = decideTranscript(command, parseable, priorFor(command.intent));
    if ((decision === 'reask' || decision === 'confirm') && source === 'voice' && await claudeCommand(result.text)) return;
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
      await commitWithFeedback(command, source, review);
    }
  }

  useEffect(() => {
    // Continuous sessions hand over commands with the wake phrase already removed.
    latestVoiceHandler.current = result => handle(result, 'voice', true);
  });

  async function stopVoice() {
    voiceLog('stopVoice', { local: !!localContinuous.current, appState: AppState.currentState });
    autoListenPending.current = false;
    setListeningSessionStarted(false);
    if (localContinuous.current) { await endVoice('mute'); return; }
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
      if (result) await handle(prepareSingleCommand(result), 'voice', true);
      else setStatus(routineRemoval.current?.request.text ?? 'No speech recognized. Try again or type a command.');
    } catch (error) {
      if (generation === voiceGeneration.current) setStatus(routineRemoval.current?.request.text ?? message(error));
    } finally {
      if (generation === voiceGeneration.current) { setPhase('idle'); busy.current = false; }
    }
  }

  async function endVoice(mode: 'close' | 'chat' | 'mute' = 'close', keepBusy = false) {
    voiceLog('endVoice', { mode, keepBusy, appState: AppState.currentState });
    autoListenPending.current = false;
    setListeningSessionStarted(false);
    setCloudWakeListening(false);
    conversation.close();
    const generation = ++voiceGeneration.current;
    if (mode !== 'mute' && pendingCommand.current?.source === 'voice') {
      pendingCommand.current = null;
      setPending(null);
    }
    if (mode === 'close') clearRoutineRemoval();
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
        if (!keepBusy) {
          busy.current = false;
          setPhase('idle');
          setStatus(routineRemoval.current?.request.text ??
            (mode === 'close' ? 'Voice session closed. Your saved sets are still here.' : 'Microphone off.'));
        }
      }
    }
  }

  async function startVoice(continuous = handsFree, automatic = false) {
    voiceLog('startVoice', { continuous, automatic, busy: busy.current, commands: !!commands, pending: !!pending,
      local: !!localContinuous.current, capture: !!capture.current, appState: AppState.currentState });
    if (busy.current || !commands || pending || localContinuous.current || realtime.current || capture.current) return;
    if (feedbackEnabled.current) tone.prepare();
    if (settings && feedbackEnabled.current) void warmPhrases(settings, fixedPhrases, preferences?.cloudVoiceId);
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
          silenceMs: voiceSilenceMs, signal, log: voiceLog, onMicState: up => setMicUp(up),
          // Started by Siri: Siri may still hold the mic for a moment, so keep trying a while.
          startupMs: automatic ? 10_000 : 5_000,
          conversation: {
            acceptSpeech: acceptConversationSpeech,
            command: result => busy.current ? null : conversation.final(result, wakePhrase),
            isComplete: completeCommand,
            stripEcho(text) {
              const prompt = feedback.echoPrompt() ?? speechPrompt.current;
              return prompt ? stripPromptEcho(text, prompt) : text;
            },
          },
          segmentedFinals: Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 18,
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
          return;
        }
        // No cloud wake listening: it would stream everything before "Hey Spotr".
        const fallback = voiceCaptureFallback(automatic);
        setListeningSessionStarted(false);
        if (fallback === 'manual-only') {
          tone.release();
          busy.current = false;
          setPhase('idle');
          setStatus('Hands-free listening is unavailable. Tap the microphone to speak, or type a command.');
          return;
        }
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
          return transcribeAudio(settings, uri, realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id));
        },
        deleteAudio,
        transcript => {
          const result = commandTranscript(transcript, 'voice', wakePhrase);
          if (pendingCommand.current?.source !== 'voice' && (parseWorkingWeight(result.text, weightUnit, !!previous) ||
            routineConversation(result.text, plans, exercises, routinePreview.current, !!planDraft.current, routineRemoval.current?.request) ||
            workoutConversation(result.text, planDraft.current, state?.activeBlock, coachFocus.current, coachHistory, weightUnit))) return false;
          const command = parseCommandResult(result, exercises, preferences?.weightUnit ?? 'kg', parsePrior);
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
      setCloudWakeListening(false);
      setStatus(error instanceof Error && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name)
        ? 'Microphone access was denied. Allow it in your browser settings, or type a command.' : message(error));
      setPhase('idle');
      busy.current = false;
    } finally {
      startingCapture.current = false;
      if (generation !== voiceGeneration.current) { tone.release(); setPhase('idle'); busy.current = false; }
    }
  }

  /** Asks what we're training whenever a workout starts empty. */
  function greet(projection: Projection | null) {
    voiceLog('greet', { projection: !!projection, blocks: projection?.blocks.length, routine: !!projection?.routineId });
    if (!workout || !projection || projection.blocks.length || projection.routineId) return;
    awaitingDay.current = Date.now();
    setStatus(greeting);
    void speak(greeting);
    // The answer often comes a while later (unlocking, putting AirPods in): give it a minute.
    conversation.expectReply(60_000);
  }

  /** The reply to the greeting: starts the plan day it names. False if it names none. */
  async function answerGreeting(text: string, source: InputSource) {
    const askedAt = awaitingDay.current;
    awaitingDay.current = 0;
    // The answer counts for a minute after the question.
    if (!askedAt || Date.now() - askedAt > 60_000 || source !== 'voice' || !workout) return false;
    const saved = await workout.store.listEvents();
    const current = workout.commands.project(saved);
    if (current && (current.blocks.length || current.routineId)) return false;
    const plan = savedPlans(saved)[0];
    const index = plan ? planDayChoice(text, plan, saved) : null;
    if (!plan || index === null) {
      // No routine day named. Answers are free speech, so look for what matters in them:
      // an exercise ("bench press") starts it; a focus ("we're doing push please") names
      // the workout. Anything else is still an answer: beep and listen, never "Say that again?".
      const exercise = exerciseNamed(text.replace(/^\s*(?:(?:we'?re|i'?m|let'?s)\s+)?(?:doing|do|start|starting|training)\s+/i, ''), exercises);
      if (exercise) {
        await commitWithFeedback({ intent: { kind: 'start', exercise }, confidence: {} }, 'voice', 'unreviewed');
        return true;
      }
      const focus = trainingFocus(text);
      if (!focus) {
        // Nothing the patterns can use ("full day", noise): keep the question open and let
        // Claude read the answer with the question as context.
        awaitingDay.current = askedAt;
        if (settings) return false;
        conversation.expectReply();
        return true;
      }
      const event = await renameWorkout(workout.store, saved, focus, 'voice');
      setEvents([...saved, event]);
      setStatus(`${focus} day. Say your first set.`);
      playFeedback(voiceFeedback.beep);
      return true;
    }
    const reply = await startSavedPlan(plan.id, index);
    setStatus(reply);
    replyQuietly(reply);
    return true;
  }

  /** Voice stays quiet: something done just beeps; questions and problems are spoken. */
  function replyQuietly(reply: string) {
    if (/^(?:Started|Saved|Plan discarded|Workout finished)\b/.test(reply)) playFeedback(voiceFeedback.beep);
    else void speak(reply);
  }

  /** A partial transcript that already says a whole set or answer: stop listening sooner. */
  function completeCommand(text: string) {
    const heard = afterWakePhrase({ text }, wakePhrase) ?? (conversation.isActive() ? { text } : null);
    if (!heard?.text.trim()) return false;
    const unit = preferences?.weightUnit ?? 'kg';
    const draft = setDraft.current;
    if (draft) return !!fillDraft(draft, heard.text, exercises, unit);
    const parsed = parseCommandResult(heard, exercises, unit, prior);
    if (!parsed || !('intent' in parsed)) return false;
    const { intent } = parsed;
    if (intent.kind !== 'log') return intent.kind === 'same' || intent.kind === 'undo';
    const { exercise, metrics } = intent;
    return !nextSlot({ ...(exercise && { exercise }), reps: metrics.reps, ...(metrics.weight && { weight: metrics.weight }) },
      { active: state?.activeBlock, knownWeight: weightKnown() });
  }

  function weightKnown() {
    return !!(workingWeight || prior?.weight);
  }

  /** Asks for the reps, weight or exercise a voice command left out. True if it asked. */
  function askForMissing(command: Parsed | null, text: string) {
    const unit = preferences?.weightUnit ?? 'kg';
    const active = state?.activeBlock;
    const context = { active, knownWeight: weightKnown() };
    let draft: Omit<SetDraft, 'asking' | 'at'> | null = null;
    if (!command) draft = weightWithoutReps(text, exercises, unit);
    else if (command.intent.kind === 'log' && !command.inferredCorrection) {
      const { exercise, metrics } = command.intent;
      draft = { ...(exercise && { exercise }), reps: metrics.reps, ...(metrics.weight && { weight: metrics.weight }) };
    }
    const slot = draft && nextSlot(draft, context);
    if (!draft || !slot) return false;
    ask({ ...draft, asking: slot, at: Date.now() });
    return true;
  }

  function ask(draft: SetDraft) {
    setDraft.current = draft;
    const question = slotQuestions[draft.asking];
    setStatus(question);
    void speak(question);
  }

  /** The answer to "How many reps?" and the like: logs the set once nothing is missing. */
  /** An exercise already in this workout under a name like this one ("Pullups" = "Pull-Ups"). */
  function exerciseInWorkout(name: string, state: Projection | null) {
    const block = state?.blocks.find(candidate => sameName(candidate.exercise_name, name));
    return block ? exercises.find(candidate => candidate.id === block.exercise_id) : undefined;
  }

  /** True when the on-phone reader will start an exercise from this text (no Claude needed). */
  function startsKnownExercise(text: string) {
    return !!exerciseNamed(text.replace(/^\s*(?:(?:ok(?:ay)?|now|so|i just said|next)[,\s]+)*(?:(?:we'?re|i'?m|let'?s|let us)\s+)?(?:doing|do|go(?:ing)?(?: to)?|on|to|start|starting)?\s*/i, '')
      .replace(/\s+(?:now|please|next)[.!?]*$/i, ''), exercises);
  }

  /**
   * Claude reads what the on-phone patterns couldn't, against the whole workout, and Spotr
   * acts on it: log (several identical sets too), start, answer a question, finish, undo.
   * True when it handled the sentence (including deciding to wait for the rest of it).
   */
  async function claudeCommand(text: string): Promise<boolean> {
    if (!settings || !workout) return false;
    const held = pendingFragment.current && Date.now() - pendingFragment.current.at < 20_000 ? `${pendingFragment.current.text} ` : '';
    pendingFragment.current = null;
    const said = `${held}${text}`.slice(-400);
    const awaiting = setDraft.current ? slotQuestions[setDraft.current.asking] : awaitingDay.current ? greeting : null;
    const history = await workout.store.listEvents();
    const before = workout.commands.project(history);
    let actions;
    try {
      const context = workoutContext(before, weightUnit, awaiting, recentWorkouts(history, before?.streamId));
      actions = (await understandCommand(settings, said, context)).actions;
    } catch (error) {
      voiceLog('understand.error', { message: message(error) });
      return false;
    }
    voiceLog('understand', { said: said.slice(0, 120), actions });
    actions = actions.filter(action => action.type !== 'none');
    if (!actions.length) {
      // Half a thought ("I did…"): keep it and take the next sentence without the wake phrase.
      pendingFragment.current = { text: said, at: Date.now() };
      conversation.expectReply();
      return true;
    }
    let current = before?.activeBlock ? { id: before.activeBlock.exercise_id, category: before.activeBlock.category } : undefined;
    let spoke = false;
    let saved = false;
    const resolved = new Map<string, Exercise>();
    for (const action of actions) {
      if (action.type === 'finish') {
        setStatus(await completeWorkout('voice'));
        playFeedback(voiceFeedback.beep);
        return true;
      }
      if (action.type === 'remove_exercise') {
        // One exercise (all its visits and sets); the session stays.
        const saved = await workout.store.listEvents();
        const latest = workout.commands.project(saved);
        const target = action.exercise
          ? latest?.blocks.find(block => block.exercise_id === exerciseNamed(action.exercise!, exercises)?.id)
            ?? latest?.blocks.find(block => block.exercise_name.toLowerCase().includes(action.exercise!.toLowerCase()))
          : latest?.activeBlock;
        const removed = target && await removeExercise(workout.store, saved, target.exercise_id, 'voice');
        setEvents(await workout.store.listEvents());
        const reply = removed ? `Removed ${target!.exercise_name.replace(/\s+[-–—]\s+Medium Grip$/i, '')}.` : 'That exercise isn’t in this workout.';
        setStatus(reply);
        if (removed) playFeedback(voiceFeedback.beep); else void speak(reply);
        spoke = true;
        continue;
      }
      if (action.type === 'restore') {
        switchingWorkoutUntil.current = Date.now() + 10_000;
        const restored = await restoreWorkout(workout.store, await workout.store.listEvents(), 'voice');
        setEvents(await workout.store.listEvents());
        const reply = restored ? 'Workout restored.' : 'Nothing to restore.';
        setStatus(reply);
        if (restored) playFeedback(voiceFeedback.beep); else void speak(reply);
        return true;
      }
      if (action.type === 'discard' || action.type === 'new_workout') {
        // "Remove this workout" archives it (restorable); "start a new one" finishes it.
        // Either way a fresh workout starts, listening carries on, and Spotr asks the day.
        switchingWorkoutUntil.current = Date.now() + 10_000;
        const saved = await workout.store.listEvents();
        const active = workout.commands.project(saved);
        if (active && active.workout.status === 'active' && !active.archived) {
          if (action.type === 'discard') await discardWorkout(workout.store, saved, 'voice');
          else await finishWorkout(workout.store, saved, new Date().toISOString(), 'voice', active.streamId);
        }
        if (actions.some(next => next.type === 'new_workout') && action.type === 'discard') continue;
        const fresh = await saveIntent({ kind: 'start' }, 'voice', 'unreviewed', false);
        setStatus(action.type === 'discard' ? 'Workout removed. New workout started.' : 'New workout started.');
        greet(fresh?.projection ?? null);
        return true;
      }
      if (action.type === 'focus') {
        if (action.exercise) {
          const saved = await workout.store.listEvents();
          const event = await renameWorkout(workout.store, saved, action.exercise.slice(0, 40), 'voice');
          setEvents([...saved, event]);
          setStatus(`${action.exercise} day. Say your first set.`);
        }
        awaitingDay.current = 0;
        saved = true;
        continue;
      }
      if (action.type === 'undo') {
        await saveIntent({ kind: 'undo', target: 'set' }, 'voice', 'unreviewed');
        saved = true;
        continue;
      }
      if (action.type === 'answer') {
        // A coaching answer from Claude: a swap for a busy machine, a weight to try, last time's sets.
        if (action.reply) {
          const said = shortReply(action.reply);
          setStatus(said);
          void speak(said);
          spoke = true;
        }
        continue;
      }
      if (action.type === 'question') {
        const latest = workout.commands.project(await workout.store.listEvents());
        const answer = action.question === 'next_exercise'
          ? latest?.nextExercise ? `Next, ${latest.nextExercise.exercise_name}.` : 'Nothing planned next.'
          : workoutAnswer(questionText(action), latest, exercises);
        if (answer) { setStatus(answer); void speak(answer); spoke = true; }
        continue;
      }
      // Same name, same exercise: a new one Claude both starts and logs is created once.
      const key = action.exercise?.trim().toLowerCase();
      const exercise = key
        ? resolved.get(key) ?? exerciseInWorkout(action.exercise!, before) ?? exerciseNamed(action.exercise!, exercises)
          ?? closestExercise(action.exercise!, exercises) ?? customExercise(newExerciseName(action.exercise!) ?? action.exercise!, randomUUID)
        : undefined;
      if (key && exercise) resolved.set(key, exercise);
      if (action.type === 'start') {
        if (exercise) {
          await saveIntent({ kind: 'start', exercise }, 'voice', 'unreviewed');
          current = { id: exercise.id, category: exercise.category };
          saved = true;
        }
        continue;
      }
      const onCurrent = !exercise || exercise.id === current?.id;
      const lastWeight = onCurrent && current?.id === before?.activeBlock?.exercise_id ? prior?.weight : undefined;
      const weight = action.weight ? { value: action.weight, unit: action.unit ?? weightUnit } : workingWeight?.weight ?? lastWeight;
      const draft = { ...(exercise && !onCurrent && { exercise }), ...(action.reps && { reps: action.reps }), ...(weight && { weight }) };
      const slot = nextSlot(draft, { active: current && { exercise_id: current.id, category: current.category }, knownWeight: !!weight });
      if (slot) { ask({ ...draft, asking: slot, at: Date.now() }); spoke = true; break; }
      for (let set = 0; set < Math.min(Math.max(action.sets ?? 1, 1), 10); set++) {
        await commit(draftCommand({ ...draft, asking: 'reps', at: 0 }), 'voice', 'unreviewed');
      }
      if (exercise) current = { id: exercise.id, category: exercise.category };
      saved = true;
    }
    if (saved && !spoke) playFeedback(voiceFeedback.beep);
    return true;
  }

  /** "Start moon jumps" with a name Spotr doesn't know creates that exercise and starts it. */
  async function startNewExercise(text: string, source: InputSource) {
    // Just an exercise name, said naturally ("bench press", "let's do bench press"): start it.
    const bare = exerciseNamed(text.replace(/^\s*(?:(?:ok(?:ay)?|now|so|i just said|next)[,\s]+)*(?:(?:we'?re|i'?m|let'?s|let us)\s+)?(?:doing|do|go(?:ing)?(?: to)?|on|to)?\s*/i, '')
      .replace(/\s+(?:now|please|next)[.!?]*$/i, ''), exercises);
    if (bare) {
      await commitWithFeedback({ intent: { kind: 'start', exercise: bare }, confidence: {} }, source === 'voice' ? 'voice' : 'manual', 'unreviewed');
      return true;
    }
    const named = /^\s*(?:start|begin|switch to|move on to|moving on to)\s+(?:exercise\s+)?(.+)$/i.exec(text)?.[1];
    const name = named && !/^(?:(?:a|the|my)\s+)?workout\b/i.test(named) ? newExerciseName(named) : null;
    if (!name) return false;
    const existing = exercises.find(exercise => exercise.name.toLowerCase() === name.toLowerCase());
    await commitWithFeedback({ intent: { kind: 'start', exercise: existing ?? customExercise(name, randomUUID) }, confidence: {} },
      source === 'voice' ? 'voice' : 'manual', 'unreviewed');
    return true;
  }

  async function answerDraft(text: string, source: InputSource) {
    const draft = setDraft.current;
    setDraft.current = null;
    if (!draft || source !== 'voice' || Date.now() - draft.at > draftMs) return false;
    let filled = fillDraft(draft, text, exercises, preferences?.weightUnit ?? 'kg');
    if (!filled && draft.asking === 'exercise') {
      // "Which exercise?" answered with a name Spotr doesn't know: it becomes a new exercise.
      const name = newExerciseName(text.replace(/^\s*(?:start|it'?s|it was|doing)\s+/i, ''));
      if (name) filled = { ...draft, exercise: customExercise(name, randomUUID) };
    }
    if (!filled) return false;
    const slot: Slot | null = nextSlot(filled, { active: state?.activeBlock, knownWeight: weightKnown() });
    if (slot) { ask({ ...filled, asking: slot, at: Date.now() }); return true; }
    const command = draftCommand(filled);
    const weight = !filled.weight && filled.weight !== null && workingWeight &&
      (!filled.exercise || filled.exercise.id === state?.activeBlock?.exercise_id) ? workingWeight.weight : undefined;
    await commitWithFeedback(weight && command.intent.kind === 'log'
      ? { ...command, intent: { ...command.intent, metrics: { ...command.intent.metrics, weight } } } : command, 'voice', 'unreviewed');
    return true;
  }

  async function startWorkoutIfNeeded() {
    if (!workout) return null;
    const saved = await workout.store.listEvents();
    const latest = workout.commands.project(saved);
    if (latest && latest.workout.status === 'active' && !latest.archived) {
      // A workout left open for hours (yesterday's, a forgotten test) is finished, not continued.
      const lastAt = Math.max(...saved.filter(event => event.stream_id === latest.streamId).map(event => Date.parse(event.occurred_at)));
      if (Date.now() - lastAt < staleWorkoutMs) return latest;
      await finishWorkout(workout.store, saved, new Date().toISOString(), 'manual', latest.streamId);
    }
    return (await saveIntent({ kind: 'start' }, 'manual', 'unreviewed', false))?.projection ?? null;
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
      await commit({ intent, confidence: {} }, 'manual', 'confirmed');
      return true;
    } catch (error) { setStatus(message(error)); return false; }
    finally { busy.current = false; setPhase(realtime.current || localContinuous.current ? 'recording' : 'idle'); }
  }

  async function runPlanButton(run: () => Promise<string>) {
    if (!workout || busy.current || pending) return;
    busy.current = true;
    setPhase('busy');
    stopFeedback();
    try { setStatus(await run()); }
    catch (error) { setStatus(message(error)); }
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
      await confirmPending(pending);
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
      if (handsFree) void startVoice(true, true);
    }, 0);
    return () => clearTimeout(start);
  });
  wakeCue.current = () => playFeedback(voiceFeedback.beep);
  useWorkoutNative({
    state, phase, listeningSessionStarted, conversationActive, micUp, weightUnit: preferences?.weightUnit ?? 'kg',
    shortcutReady: Boolean(workout && workoutAccess && wakeReady),
    shortcutBlockedByActivation: activationRequired && preferences?.activated === false,
    stopListening: endVoice,
    switchingWorkout: () => Date.now() < switchingWorkoutUntil.current,
    stopFeedback,
    async onStartWorkoutIntent() {
      if (!workout || !workoutAccess || busy.current || pending) return;
      let started: Projection | null;
      try { if (!(started = await startWorkoutIfNeeded())) return; }
      catch (error) { setStatus(message(error)); return; }
      openVoice?.();
      if (!listeningSessionStarted && handsFree) await startVoice(true, true);
      voiceLog('siriStart', { recording: !!localContinuous.current, appState: AppState.currentState });
      // Let Siri finish its own reply first, or it cuts the greeting off.
      setTimeout(() => greet(started), 1200);
    },
    async onBackgroundWorkoutIntent(prepare, complete) {
      voiceLog('backgroundIntent', { workout: !!workout, access: workoutAccess, busy: busy.current, pending: !!pending,
        capture: !!capture.current, appState: AppState.currentState });
      if (!workout || !workoutAccess || busy.current || pending || capture.current) { await complete(false); return; }
      let started: Projection | null = null;
      await startBackgroundWorkout({
        weightUnit: preferences?.weightUnit ?? 'kg',
        startWorkout: async () => (started = await startWorkoutIfNeeded()),
        prepare, complete,
        isRecording: () => Boolean(realtime.current || localContinuous.current),
        async startRecording() {
          if (handsFree) await startVoice(true, true);
          else setStatus('Hands-free listening is off. Tap the microphone to speak, or type a command.');
        },
        async stopRecording() {
          if (!capture.current && !realtime.current && !localContinuous.current && !startingCapture.current) return;
          await endVoice();
          setStatus('Microphone unavailable for the workout shortcut. Tap the microphone to speak, or type a command.');
        },
      });
      voiceLog('backgroundIntent.done', { recording: !!(realtime.current || localContinuous.current), started: !!started });
      if (realtime.current || localContinuous.current) greet(started);
    },
  });

  return {
    historyReady: !!commands, historyError,
    state, events, status, input, setInput, transcript, phase,
    pending: !pending ? null : 'workingWeight' in pending ? describeWorkingWeightConfirmation(pending.workingWeight) : describe(pending.command.intent),
    plans, activeTarget, workingWeight: workingWeight?.weight,
    saveRoutine: (plan: WorkoutPlan, id?: string, version?: string) => persistRoutine(plan, 'manual', id, version),
    setExerciseRest(blockId: string, restSeconds?: number) {
      return runPlanButton(async () => {
        if (!workout) return '';
        setEvents(await setActiveExerciseRest(workout.store, blockId, restSeconds));
        return 'Rest updated for this workout.';
      });
    },
    startPlan: (id: string) => runPlanButton(() => startSavedPlan(id)),
    async finishWorkout(expectedStreamId: string) {
      if (!workout || pending || busy.current ||
        !canFinishWhileListening(phase, !!(localContinuous.current || realtime.current))) return false;
      busy.current = true;
      setPhase('busy');
      void stopFeedback();
      try {
        setStatus(await completeWorkout('manual', expectedStreamId));
        return true;
      } catch (error) { setStatus(message(error)); return false; }
      finally { busy.current = false; setPhase('idle'); }
    },
    parsed: parsed ? describe(parsed.command.intent) + confidenceLabel(parsed.source, parsed.command.confidence) : null,
    preferences, preferenceError, updatePreferences, onboardingSound, setOnboardingSound,
    onboardingStep, rememberOnboardingStep,
    onboardingVoiceCheck, setOnboardingVoiceCheck, onboardingPermissions, setOnboardingPermissions,
    activationRequired,
    conversationActive, cloudWakeListening, previewCloudVoice, stopVoicePreview: stopFeedback,
    restTimer: rest.timer, adjustRest: rest.adjust, skipRest: rest.skip,
    disabled: !commands || phase === 'starting' || phase === 'busy' || !!capture.current || !!pending,
    voiceDisabled: phase !== 'recording' && (!commands || phase !== 'idle' || !!pending),
    cloud, cloudIssue, endpoint, token, setToken, handsFree, setHandsFree() {}, wakePhrase, wakeInput, setWakeInput,
    setCloud(value: boolean) { if (value) setProxyStatus(null); setCloudEnabled(value); },
    toggleFeedback() {
      void stopFeedback();
      if (restChime.playing) restChime.pause();
      const enabled = !feedbackEnabled.current;
      if (!enabled) autoListenPending.current = false;
      feedbackEnabled.current = enabled;
      if (enabled) tone.prepare();
      void updatePreferences({ feedbackEnabled: enabled }).then(saved => {
        if (!saved) feedbackEnabled.current = preferences?.feedbackEnabled ?? true;
      });
    },
    async saveWake(value = wakeInput) {
      if (!isWakePhraseDraftValid(value)) { setStatus('Use English letters or numbers for the wake phrase.'); return false; }
      const phrase = normalizeWakePhrase(value);
      try { await saveWakePhrase(phrase); setWakePhrase(phrase); setWakeInput(phrase); setStatus('Wake phrase saved.'); return true; }
      catch (error) { setStatus(message(error)); return false; }
    },
    submit, submitIntent, accept, startVoice, stopVoice, endVoice,
    switchToChat: () => endVoice('chat'),
    readMicLevel() {
      if (phase !== 'recording') return 0;
      if (realtime.current) return realtimeLevel.current;
      const db = recorder.getStatus().metering;
      return db === undefined ? 0 : Math.min(1, Math.pow(10, db / 20) * 7);
    },
    cancel() { void stopFeedback(); pendingCommand.current = null; setPending(null); setStatus(commandDiscarded); },
  };
}
