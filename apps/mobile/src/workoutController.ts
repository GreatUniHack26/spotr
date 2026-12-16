import {
  defaultExerciseCatalogue as exercises, lastSet, makeWorkoutCommands, parseCommandResult,
  finishWorkout, nextPlanDay, savedPlans, savePlan, startPlanDay, restPrompt, routineConversation, routineRemovalReply,
  buildCoachHistory, coachTargetText, parseWorkingWeight, workingWeightText, workingWeightTooHigh,
  type Exercise, type Intent, type Parsed, type PlanDraft, type Projection, type Source, type Transcript, type WorkoutCommands, type WorkoutEvent, type WorkoutStore, type WorkingWeight, type RoutineRemoval, type WorkoutPlan,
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
import { siriSetReply, siriSetText, siriStatusReply, type SiriCommand } from './native/siriCommands';
import { duckAudio, mixAudio } from './voice/audioMode';
import { decideTranscript } from './voice/confidence';
import { deleteAudio, getProxyStatus, transcribeAudio, type CloudSettings } from './voice/elevenlabs';
import {
  createFeedbackEchoGuard, createVoiceFeedback, localWebVoice, playSavedFeedback, voiceFeedback, watchClipStatus,
  type FeedbackSpeechOptions, type VoiceFeedback,
} from './voice/feedback';
import { realtimeKeyterms } from './voice/keyterms';
import { localRecognizer } from './voice/local';
import { createLocalContinuousRecognizer } from './voice/local-continuous';
import { supportsPcm } from './voice/mic';
import { cloudVoiceIssue, confidenceLabel, type InputSource, type ProxyStatus } from './voice/presentation';
import { FallbackRecognizer, type Capture } from './voice/recognizer';
import { startRealtime, voiceSilenceMs, type RealtimeSession } from './voice/realtime';
import { allowRecordingHaptics } from './voice/recordingHaptics';
import { loadWakePhrase, saveWakePhrase } from './voice/settings';
import { afterWakePhrase, commandTranscript, defaultWakePhrase, normalizeWakePhrase } from './voice/wake';
import { confirmationReply, shouldRenewSession } from './voice/session';
import { commandMetricContext } from './workoutPresentation';
import { useFeedbackTone } from './voice/useFeedbackTone';
import { commandDiscarded, workoutConversation } from './workoutConversation';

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
  const [historyError, setHistoryError] = useState('');
  const [status, setStatus] = useState('Getting your workout ready…');
  const [savedWorkingWeights, setSavedWorkingWeights] = useState<SavedWorkingWeights>([]);
  const [input, setInput] = useState('');
  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<{ command: Parsed; source: InputSource } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'busy'>('idle');
  const [listeningSessionStarted, setListeningSessionStarted] = useState(false);
  const [cloud, setCloud] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  const [token, setToken] = useState('');
  const [handsFree, setHandsFree] = useState(true);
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
  const latestVoiceHandler = useRef<((result: Transcript, wakeHandled: boolean) => Promise<void>) | null>(null);
  const waitingForConfirm = useRef(false);
  const planDraft = useRef<PlanDraft | null>(null);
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
  const endpoint = process.env.EXPO_PUBLIC_VOICE_PROXY_URL ||
    (Platform.OS === 'web' ? globalThis.location.origin : '');
  const testerToken = token.trim();
  const cloudIssue = cloudVoiceIssue(endpoint, testerToken, proxyStatus);
  const settings: CloudSettings | null = cloud && !cloudIssue ? { endpoint, token: testerToken } : null;
  const handsFreeAvailable = continuousVoiceEntry(handsFree, Platform.OS, !!settings && supportsPcm());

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

  async function speak(text: string, { voiceIdentifier = preferences?.deviceVoiceIdentifier }: FeedbackSpeechOptions = {}) {
    cancelQueuedFeedback();
    const version = feedbackVersion.current;
    tone.stop();
    void feedback.stop();
    if (!feedbackEnabled.current) return;
    const installed = await resolveDeviceVoiceIdentifier(voiceIdentifier, Speech.getAvailableVoicesAsync);
    if (version !== feedbackVersion.current || !feedbackEnabled.current) return;
    return feedback.speak(text, undefined, { voiceIdentifier: installed });
  }

  function isFeedbackPlaying() { return feedback.isPlaying() || echoGuard.current.blocksRecognition(); }

  async function saveIntent(intent: Intent, source: Source, review: 'confirmed' | 'check_me' | 'unreviewed') {
    if (!workout) return;
    const next = await commitCommand(workout.store, workout.commands, intent, source, review);
    const projection = workout.commands.project(next);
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
    if (Platform.OS === 'ios' && !(target && source === 'voice')) AccessibilityInfo.announceForAccessibility(reply);
    if (target && source === 'voice') void speak(`${command.intent.kind === 'start' ? command.intent.exercise?.name : ''}. ${target}`);
    return !!target;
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
    const next = [...saved, event];
    setEvents(next);
    coachFocus.current = undefined;
    const projection = workout.commands.project(next);
    const target = targetText(projection, buildCoachHistory(next, event.stream_id));
    return `Started ${day.name}.${target ? ` ${projection?.activeBlock?.exercise_name}: ${target}` : ''}`;
  }

  async function completeWorkout(source: Source, expectedStreamId?: string) {
    if (!workout) throw new Error('Workout history is not ready.');
    const saved = await workout.store.listEvents();
    const event = await finishWorkout(workout.store, saved, new Date().toISOString(), source, expectedStreamId);
    if (listeningSessionStarted) await endVoice();
    setEvents(latest => [...new Map([...saved, ...latest, event].map(entry => [entry.id, entry])).values()]);
    rest.skip();
    coachFocus.current = undefined;
    return 'Workout finished.';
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
    const result = wakeHandled ? transcript : commandTranscript(transcript, source, wakePhrase);
    setTranscript(result.text);
    const confirmationHint = handsFreeAvailable
      ? `Say “${wakePhrase} confirm” to save, or “${wakePhrase} discard” to cancel.`
      : 'Type yes or no, or tap Confirm or Discard.';
    if (pending && (source === 'manual' || pending.source === 'voice')) {
      const reply = confirmationReply(result.text);
      if (!reply) {
        setStatus(confirmationHint);
        if (source === 'voice') playFeedback(voiceFeedback.confirmationReply);
        return;
      }
      setPending(null);
      waitingForConfirm.current = false;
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
          setPending({ workingWeight, source });
          waitingForConfirm.current = source === 'voice';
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
    const conversation = routine ? null : workoutConversation(result.text, planDraft.current, state?.activeBlock, coachFocus.current, coachHistory, weightUnit);
    if (conversation?.discardedCommand) {
      setParsed(null);
      setStatus(conversation.discardedCommand);
      if (source === 'voice') void speak(conversation.discardedCommand);
      return;
    }
    if (conversation?.recommendation) {
      const { recommendation } = conversation;
      coachFocus.current = recommendation.focus;
      setParsed(null);
      setStatus(recommendation.reply);
      if (source === 'voice') void speak(recommendation.reply);
      return;
    }
    if (conversation?.questionReply) {
      setParsed(null);
      setStatus(conversation.questionReply);
      if (source === 'voice') void speak(conversation.questionReply);
      return;
    }
    if (workout && (routine || conversation)) {
      const plan = conversation && 'plan' in conversation ? conversation.plan : null;
      const action = conversation && 'action' in conversation ? conversation.action : null;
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
      if (source === 'voice') void speak(reply);
      return;
    }
    const outcome = parseCommandResult(result, exercises, preferences?.weightUnit ?? 'kg', parsePrior);
    if (outcome && 'multipleSets' in outcome) {
      setParsed(null);
      const prompt = 'What were the reps and weight for one set? Log each set separately.';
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
    setParsed(command ? { command, source } : null);
    if (!command) {
      setStatus(`Command not recognized. ${hint}`);
      if (source === 'voice') playFeedback(voiceFeedback.reask);
      return;
    }
    if (source === 'manual' && !command.inferredCorrection && !command.exerciseNeedsConfirmation) {
      return commitWithFeedback(command, source, 'confirmed');
    }
    const decision = decideTranscript(command, result, priorFor(command.intent));
    if (decision === 'reask') {
      setStatus('I’m not sure about the numbers. Please say the command again.');
      if (source === 'voice') playFeedback(voiceFeedback.reask);
    } else if (decision === 'confirm') {
      setPending({ command, source });
      waitingForConfirm.current = source === 'voice';
      setStatus('Check the command before it is saved.');
      if (source === 'voice') playFeedback(voiceFeedback.confirm(describe(command.intent)));
    } else {
      const review = decision === 'check_me' ? 'check_me' : 'unreviewed';
      await commitWithFeedback(command, source, review);
    }
  }

  useEffect(() => {
    latestVoiceHandler.current = (result, wakeHandled) => handle(result, 'voice', wakeHandled);
    waitingForConfirm.current = pending?.source === 'voice';
  });

  async function stopVoice() {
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

  async function endVoice(mode: 'close' | 'chat' | 'mute' = 'close') {
    setListeningSessionStarted(false);
    const generation = ++voiceGeneration.current;
    if (mode !== 'mute') setPending(current => current?.source === 'voice' ? null : current);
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
        busy.current = false;
        setPhase('idle');
        setStatus(routineRemoval.current?.request.text ??
          (mode === 'close' ? 'Voice session closed. Your saved sets are still here.' : 'Microphone off.'));
      }
    }
  }

  async function listenRealtime(cloudSettings: CloudSettings, generation: number, continuous: boolean) {
    let armedUntil = 0;
    let received = false;
    const connectedAt = Date.now();
    const session = await startRealtime(cloudSettings, {
      continuous,
      isFeedbackPlaying: continuous ? isFeedbackPlaying : undefined,
      keyterms: realtimeKeyterms(wakePhrase, exercises, state?.activeBlock?.exercise_id),
      signal: voiceAbort.current?.signal,
      onLevel(level) { realtimeLevel.current = level; },
      onPartial(text) {
        if (generation !== voiceGeneration.current) return;
        if (isFeedbackPlaying()) {
          armedUntil = 0;
          return;
        }
        if (!continuous || armedUntil > Date.now() || afterWakePhrase({ text }, wakePhrase)) setTranscript(text);
      },
      onFinal(result) {
        if (generation !== voiceGeneration.current) return;
        if (isFeedbackPlaying()) {
          armedUntil = 0;
          return;
        }
        if (continuous && busy.current) return;
        let command = result;
        if (continuous) {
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
        if (!continuous) setPhase('busy');
        void latestVoiceHandler.current?.(command, continuous).catch(error => setStatus(message(error))).finally(() => {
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
            busy.current = false;
            setPhase('idle');
            setStatus(message(error));
          });
          return;
        }
        setListeningSessionStarted(false);
        if (continuous) tone.release();
        if (!continuous && received) return;
        busy.current = false;
        setPhase('idle');
        setStatus(routineRemoval.current?.request.text ??
          (error ? error.message : continuous ? 'Hands-free listening stopped.' : 'No speech recognized. Try again or type a command.'));
      },
    });
    if (generation !== voiceGeneration.current) { await session.stop(true); return; }
    realtime.current = session;
    setPhase('recording');
    if (continuous) busy.current = false;
    setStatus(continuous ? `Listening for “${wakePhrase}”…` : 'Listening… pauses end the command.');
  }

  async function startVoice(continuous = handsFreeAvailable) {
    continuous = continuousVoiceEntry(continuous, Platform.OS, !!settings && supportsPcm());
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
        const signal = voiceAbort.current.signal;
        let ended = false;
        const session = await createLocalContinuousRecognizer({
          wakePhrase, silenceMs: voiceSilenceMs, signal, isFeedbackPlaying,
          onCommand(result) {
            if (generation !== voiceGeneration.current || busy.current || isFeedbackPlaying()) return;
            busy.current = true;
            void latestVoiceHandler.current?.(result, true).catch(error => setStatus(message(error))).finally(() => {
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
            tone.release();
            setListeningSessionStarted(false);
            busy.current = false;
            setPhase('idle');
            setStatus('On-device hands-free listening stopped.');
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
          throw new Error('On-device hands-free listening is unavailable. Check microphone permission and on-device speech support.');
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
        raw => {
          const result = prepareSingleCommand(raw);
          if (!waitingForConfirm.current && (parseWorkingWeight(result.text, weightUnit, !!previous) ||
            routineConversation(result.text, plans, exercises, routinePreview.current, !!planDraft.current, routineRemoval.current?.request) ||
            workoutConversation(result.text, planDraft.current, state?.activeBlock, coachFocus.current, coachHistory, weightUnit))) return false;
          const command = parseCommandResult(result, exercises, preferences?.weightUnit ?? 'kg', parsePrior);
          return !!command && 'intent' in command && decideTranscript(command, result, priorFor(command.intent)) === 'reask';
        },
        false,
      );
      const session = await recognizer.start({ saveAudio: !!settings,
        onTranscript: text => { if (generation === voiceGeneration.current) setTranscript(text); },
        onEnd: () => { if (generation === voiceGeneration.current) void stopVoice(); } });
      if (generation !== voiceGeneration.current) { await session?.stop(true); return; }
      capture.current = session;
      if (!capture.current) throw new Error(cloud && cloudIssue
        ? `On-device recognition is unavailable. ElevenLabs: ${cloudIssue} You can still type a command.`
        : 'On-device recognition is unavailable. Type a command or enable the optional voice service.');
      setPhase('recording');
      setStatus('Listening… tap Stop if the microphone does not stop automatically.');
      captureTimeout.current = setTimeout(() => { void stopVoice(); }, 12_000);
    } catch (error) {
      if (generation !== voiceGeneration.current) return;
      setListeningSessionStarted(false);
      setStatus(message(error));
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
    return (await saveIntent({ kind: 'start' }, 'manual', 'unreviewed'))?.projection ?? null;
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

  async function siriContext() {
    if (!workout) throw new Error('Workout history is not ready.');
    const saved = await workout.store.listEvents();
    const projection = workout.commands.project(saved);
    const active = projection?.workout.status === 'active' && !projection.archived ? projection : null;
    const weight = workingWeightFor(savedWorkingWeights, active?.activeBlock?.id, active?.blocks) ?? undefined;
    const history = buildCoachHistory(saved, weight ? undefined : active?.streamId);
    const target = targetText(active, history, weight);
    return { active, history, target: active && lastSet(active) && target.startsWith('No previous sets') ? '' : target };
  }

  function siriSetSummary(projection: Projection | null | undefined, target: string) {
    const set = projection && lastSet(projection);
    const metrics = set && commandMetricContext(set.record, weightUnit).preferred;
    if (!metrics) return 'Saved.';
    return siriSetReply(metrics.weight?.value ?? 0, metrics.reps, weightUnit, projection?.activeBlock?.exercise_name, target);
  }

  async function runSiriCommand(command: SiriCommand): Promise<string> {
    const context = await siriContext();
    const { active } = context;
    if (command.kind === 'status') return siriStatusReply(active, weightUnit, context.target);
    if (command.kind === 'start') {
      if (active) return siriStatusReply(active, weightUnit, context.target);
      await saveIntent({ kind: 'start' }, 'manual', 'unreviewed');
      coachFocus.current = undefined;
      return 'Workout started. Say “Switch exercise in Spotr” to pick an exercise, then “Log a set in Spotr” after each set.';
    }
    if (command.kind === 'coach') {
      const question = command.question.trim();
      if (!question) return 'What do you want to ask your coach?';
      const answer = workoutConversation(question, null, active?.activeBlock, coachFocus.current, context.history, weightUnit);
      if (answer && 'recommendation' in answer && answer.recommendation) {
        coachFocus.current = answer.recommendation.focus;
        return answer.recommendation.reply;
      }
      if (answer && 'questionReply' in answer && answer.questionReply) return answer.questionReply;
      return context.target
        ? `${context.target} You can also ask for an alternative, like “the bench is taken, what else can I do?”`
        : 'I can help once you’ve started an exercise. Ask for an alternative, like “the bench is taken, what else can I do?”';
    }
    if (command.kind === 'exercise') {
      const name = command.name.trim();
      const outcome = name ? parseCommandResult({ text: `start ${name}` }, exercises, weightUnit) : null;
      if (outcome && 'options' in outcome) {
        return outcome.options.length
          ? `Which exercise did you mean: ${outcome.options.map(exercise => exercise.name).join(', ')}? Say “Switch exercise in Spotr” again.`
          : `I couldn’t find ${name}. Say “Switch exercise in Spotr” again with its full name.`;
      }
      const intent = outcome && 'intent' in outcome ? outcome.intent : null;
      if (intent?.kind !== 'start' || !intent.exercise) return `I couldn’t find ${name || 'that exercise'}. Say “Switch exercise in Spotr” again with its full name.`;
      if (outcome && 'exerciseNeedsConfirmation' in outcome && outcome.exerciseNeedsConfirmation) {
        return `Did you mean ${intent.exercise.name}? Say “Switch exercise in Spotr” again with its full name.`;
      }
      await saveIntent(intent, 'manual', 'confirmed');
      coachFocus.current = undefined;
      const next = await siriContext();
      return [`Switched to ${next.active?.activeBlock?.exercise_name ?? intent.exercise.name}.`, next.target].filter(Boolean).join(' ');
    }
    if (!active) return 'No workout is running. Say “Begin my workout in Spotr” to start one.';
    if (command.kind === 'finish') return await completeWorkout('manual', active.streamId);
    if (!active.activeBlock) return 'Pick an exercise first. Say “Switch exercise in Spotr”.';
    if (command.kind === 'log') {
      if (!siriSetText(command.weight, command.reps, weightUnit)) {
        return 'That set doesn’t look right. Say a weight up to 1000 and 1 to 100 reps.';
      }
      const metrics = command.weight > 0
        ? { reps: command.reps, weight: { value: command.weight, unit: weightUnit } }
        : { reps: command.reps };
      const saved = await saveIntent({ kind: 'log', metrics }, 'manual', 'confirmed');
      return siriSetSummary(saved?.projection, (await siriContext()).target);
    }
    if (command.kind === 'undo') {
      if (!active.lastSetEventId && !active.lastSetRemovalId) return 'You haven’t logged a set yet.';
      await saveIntent({ kind: 'undo', target: 'set' }, 'manual', 'confirmed');
      return 'Last set removed.';
    }
    if (!lastSet(active)) return 'You haven’t logged a set yet.';
    const saved = await saveIntent({ kind: 'same' }, 'manual', 'confirmed');
    return siriSetSummary(saved?.projection, (await siriContext()).target);
  }

  const activationRequired = shouldRequireActivation(Platform.OS, process.env.EXPO_PUBLIC_ACTIVATION_API_URL);
  const workoutAccess = canOpenWorkout(preferences, activationRequired);
  useWorkoutNative({
    state, phase, listeningSessionStarted, weightUnit: preferences?.weightUnit ?? 'kg',
    shortcutReady: Boolean(workout && workoutAccess && wakeReady),
    siriReady: Boolean(workout && preferences),
    shortcutBlockedByActivation: activationRequired && preferences?.activated === false,
    stopListening: endVoice,
    stopFeedback,
    async onStartWorkoutIntent() {
      if (!workout || !workoutAccess || busy.current || pending) return;
      try { if (!await startWorkoutIfNeeded()) return; }
      catch (error) { setStatus(message(error)); return; }
      if (listeningSessionStarted) { openVoice?.(); return; }
      setHandsFree(true);
      openVoice?.();
      await startVoice(true);
    },
    async onSiriCommand(command) {
      if (!workout || !workoutAccess) return 'Open Spotr to finish setting up first.';
      if (pending) return 'Open Spotr to confirm or discard your last command first.';
      if (realtime.current || localContinuous.current || capture.current) {
        return 'Spotr is listening right now. Tell Spotr directly, or stop listening first.';
      }
      if (busy.current) return 'Spotr is busy. Try again in a moment.';
      busy.current = true;
      void stopFeedback();
      try {
        const reply = await runSiriCommand(command);
        setStatus(reply);
        return reply;
      } catch (error) { return message(error); }
      finally { busy.current = false; }
    },
    async onBackgroundWorkoutIntent(prepare, complete) {
      if (!workout || !workoutAccess || busy.current || pending || capture.current) { await complete(false); return; }
      await startBackgroundWorkout({
        weightUnit: preferences?.weightUnit ?? 'kg',
        startWorkout: startWorkoutIfNeeded, prepare, complete,
        isRecording: () => Boolean(realtime.current || localContinuous.current),
        async startRecording() { setHandsFree(true); await startVoice(true); },
        stopRecording: endVoice,
      });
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
      if (!workout || pending || phase !== 'idle' || busy.current) return false;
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
    restTimer: rest.timer, adjustRest: rest.adjust, skipRest: rest.skip,
    disabled: !commands || phase !== 'idle' || !!pending,
    voiceDisabled: phase !== 'recording' && (!commands || phase !== 'idle' || !!pending),
    cloud, cloudIssue, endpoint, token, setToken, handsFree: phase === 'recording' ? listeningSessionStarted : handsFreeAvailable, setHandsFree, wakePhrase, wakeInput, setWakeInput,
    setCloud(value: boolean) { setProxyStatus(null); setCloud(value); },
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
    cancel() { void stopFeedback(); setPending(null); setStatus(commandDiscarded); },
  };
}
