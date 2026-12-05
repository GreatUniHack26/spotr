import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { redeemActivationKey } from '../ui/activation';
import { Button, colors, s } from '../ui/components';
import { feedback } from '../ui/haptics';
import { LoggingTutorial } from '../ui/LoggingTutorial';
import { RadioChoice } from '../ui/RadioChoice';
import { MotionPressable as Pressable } from '../ui/motion';
import { OnboardingFrame, onboardingStyles as o } from '../ui/OnboardingFrame';
import { VoiceCheckStep } from '../ui/VoiceCheckStep';
import { VoiceOrb } from '../ui/VoiceOrb';
import { VoicePicker } from '../ui/VoicePicker';
import { PermissionPreview } from '../ui/PermissionPreview';
import { canFinishOnboarding, canOpenWorkout, resolveOnboardingStep } from '../ui/preferences';
import { getActivationDeviceId } from '../ui/storage';
import { readVoicePermission, type PermissionKind, type VoicePermission } from '../voice/permissions';

const initial: VoicePermission = { status: 'undetermined', canAskAgain: true };
const label = (value: VoicePermission) => ({ undetermined: 'Not enabled', granted: 'Allowed', denied: 'Blocked', unavailable: 'Unavailable' })[value.status];
const silence = () => 0;
export default function Onboarding() {
  const { step: parameter, direction } = useLocalSearchParams<{ step?: string; direction?: string }>();
  const app = useWorkout();
  const unitGroup = useId();
  const { preferences, updatePreferences, onboardingSound: sound, setOnboardingSound: setSound, setOnboardingPermissions: remember, rememberOnboardingStep } = app;
  const { step: position, lastStep, setupStep: step, activationStep } = resolveOnboardingStep(parameter, preferences, app.activationRequired, app.onboardingStep);
  const [key, setKey] = useState('');
  const [redeemed, setRedeemed] = useState(false);
  const busy = useRef(false);
  const cache = useRef(app.onboardingPermissions);
  const [mic, setMic] = useState<VoicePermission>(app.onboardingPermissions.microphone ?? initial);
  const [speech, setSpeech] = useState<VoicePermission>(app.onboardingPermissions.speech ?? initial);
  const [checked, setChecked] = useState<number | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voicePickerPending, setVoicePickerPending] = useState(false);
  const [notice, setNotice] = useState('');
  const incomplete = !!preferences && !preferences.onboarded;
  useEffect(() => {
    if (!incomplete) return;
    void rememberOnboardingStep(step).catch(() => setNotice('Could not save setup progress. Please try again.'));
  }, [incomplete, rememberOnboardingStep, step]);
  const checking = step >= 4 && checked !== step;
  const kind: PermissionKind | null = step === 4 ? 'microphone' : step === 5 ? 'speech' : null;
  const permission = kind === 'microphone' ? mic : speech;
  const unit = preferences?.weightUnit ?? 'kg';
  const savePermission = useCallback((kind: PermissionKind, result: VoicePermission) => {
    cache.current = { ...cache.current, [kind]: result };
    remember(cache.current);
    (kind === 'microphone' ? setMic : setSpeech)(result);
  }, [remember]);
  useEffect(() => {
    if (step < 4) return;
    let active = true;
    let generation = 0;
    function refresh() {
      if (!active) return;
      const current = ++generation;
      setChecked(0);
      void Promise.all([readVoicePermission('microphone').catch(() => initial), readVoicePermission('speech').catch(() => initial)]).then(results => {
        if (!active || current !== generation) return;
        (['microphone', 'speech'] as const).forEach((kind, index) => {
          const result = results[index];
          const previous = cache.current[kind];
          savePermission(kind, result.status === 'undetermined' && previous?.status === 'unavailable' ? previous : result);
        });
        setChecked(step);
      });
    }
    refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { active = false; subscription.remove(); };
  }, [savePermission, step]);
  function next() { setNotice(''); router.replace({ pathname: '/onboarding', params: { step: String(position + 1), direction: 'forward' } }); }
  function back() {
    setNotice('');
    if (position > 1) router.replace({ pathname: '/onboarding', params: { step: String(position - 1), direction: 'back' } });
    else { setSound(preferences?.feedbackEnabled ?? true); router.replace('/settings'); }
  }
  async function activate() {
    if (!preferences || busy.current) return;
    if (preferences.activated) { next(); return; }
    busy.current = true;
    setSaving(true);
    setNotice('');
    try {
      if (!redeemed) {
        const error = await redeemActivationKey(process.env.EXPO_PUBLIC_ACTIVATION_API_URL, key, getActivationDeviceId, __DEV__);
        if (error) { setNotice(error); return; }
        setRedeemed(true);
        setKey('');
      }
      if (await updatePreferences({ activated: true })) next();
    } finally { busy.current = false; setSaving(false); }
  }
  async function requestPermission(request: boolean) {
    if (!kind) return;
    setRequesting(true);
    try { const result = await readVoicePermission(kind, request); savePermission(kind, result); if (request) feedback(result.status === 'granted' ? 'success' : 'warning'); }
    catch { setNotice('Could not check this permission. You can retry or continue.'); }
    finally { setRequesting(false); }
  }
  async function allow() {
    if (permission.status === 'granted' || permission.status === 'unavailable') { next(); return; }
    if (permission.status === 'denied' && !permission.canAskAgain) {
      if (Platform.OS === 'web') await requestPermission(false);
      else {
        setRequesting(true);
        try { await rememberOnboardingStep(step); await Linking.openSettings(); }
        catch { setNotice('Could not save setup progress or open Settings. Please try again.'); }
        finally { setRequesting(false); }
      }
    } else await requestPermission(true);
  }
  async function finish(voice = false) {
    if (busy.current || !canFinishOnboarding(preferences, app.activationRequired)) return;
    busy.current = true;
    setSaving(true);
    try {
      if (await updatePreferences({ onboarded: true, feedbackEnabled: sound })) {
        await rememberOnboardingStep(1).catch(() => {});
        router.replace(voice ? '/voice' : '/');
      }
    }
    finally { busy.current = false; setSaving(false); }
  }
  const ready = mic.status === 'granted' && speech.status === 'granted';
  if (step === 6) return <VoiceCheckStep step={position} total={lastStep} direction={direction === 'back' ? 'back' : 'forward'} ready={ready} checking={checking} next={next} back={back} />;
  const canFinish = canFinishOnboarding(preferences, app.activationRequired);
  const activationButton = preferences?.activated ? 'Continue' : saving ? 'Activating…' : redeemed ? 'Retry saving' : 'Activate';
  const permissionButton = requesting ? 'Waiting for permission…' : checking ? 'Checking…' : ['granted', 'unavailable'].includes(permission.status) ? 'Continue' : permission.status === 'denied' && !permission.canAskAgain ? Platform.OS === 'web' ? 'Check again' : 'Open Settings' : kind === 'microphone' ? 'Allow microphone' : 'Allow speech recognition';
  const footer = <View style={o.footer}>
    {!!(notice || app.preferenceError) && <Text style={s.muted} accessibilityLiveRegion="polite">{notice || app.preferenceError}</Text>}
    <Button label={activationStep ? activationButton : kind ? permissionButton : step === 1 ? 'Get started' : step === 8 ? saving ? 'Saving…' : 'Finish setup' : 'Continue'} disabled={requesting || saving || checking || !preferences || (step === 7 && voicePickerPending) || (step === 8 && !canFinish) || (activationStep && !preferences.activated && !redeemed && !key.trim())}
      onPress={() => { if (activationStep) void activate(); else if (kind) void allow(); else if (step === 8) void finish(); else { if (step === 1) { cache.current = {}; remember({}); app.setOnboardingVoiceCheck(null); } next(); } }} />
    {!!kind && permission.status !== 'granted' && <Pressable accessibilityRole="button" disabled={requesting} onPress={() => { if (permission.status === 'unavailable') void requestPermission(true); else next(); }} style={o.skip}><Text style={s.muted}>{permission.status === 'unavailable' ? 'Try again' : `Continue without ${kind === 'microphone' ? 'microphone' : 'speech'}`}</Text></Pressable>}
    {!!kind && permission.status === 'denied' && Platform.OS !== 'web' && <Button label="Check again" secondary disabled={requesting} onPress={() => { void requestPermission(false); }} />}
    {step === 8 && ready && <Button label="Open voice" secondary disabled={saving || !canFinish} onPress={() => { void finish(true); }} />}
  </View>;
  return <OnboardingFrame step={position} total={lastStep} direction={direction === 'back' ? 'back' : 'forward'} footer={footer} onBack={position > 1 || canOpenWorkout(preferences, app.activationRequired) ? back : undefined} backDisabled={requesting || saving || (redeemed && !preferences?.activated)}>
    {step === 1 ? <>
      <VoiceOrb active={false} readLevel={silence} compact />
      <Text style={s.display} accessibilityRole="header">Set up spotr</Text>
      <Text style={s.muted}>Log exercises, weight and reps by voice or by hand.</Text>
    </> : activationStep ? <>
      <Text style={s.title} accessibilityRole="header">Activate spotr</Text>
      {preferences?.activated ? <Text style={s.body}>This device is activated.</Text> : <>
        <Text style={s.muted}>Enter your activation key.</Text>
        <TextInput value={key} onChangeText={setKey} accessibilityLabel="Activation key" placeholder="Activation key" placeholderTextColor={colors.quiet} style={s.input} autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!saving && !redeemed} />
      </>}
    </> : step === 2 ? <>
      <Text style={s.title} accessibilityRole="header">Try logging</Text><LoggingTutorial />
    </> : step === 3 ? <>
      <Text style={s.title} accessibilityRole="header">Weight units</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Weight units" style={{ flexDirection: 'row', gap: 12 }}>{(['kg', 'lb'] as const).map(value => <RadioChoice key={value} group={unitGroup} checked={unit === value} onSelect={() => { void updatePreferences({ weightUnit: value }); }} style={[styles.unit, unit === value && styles.selected]}><Text style={[s.title, unit === value && s.accent]}>{value}</Text></RadioChoice>)}</View>
      <Text style={s.muted}>You can change this during a workout.</Text>
    </> : step === 4 || step === 5 ? <>
      <PermissionPreview speech={step === 5} />
      <Text style={s.title} accessibilityRole="header">{step === 4 ? 'Allow microphone' : 'Speech recognition'}</Text>
      <Text style={s.muted}>{step === 4 ? 'Use your microphone to log sets. Listening starts only when you start a voice session.' : 'Turn speech into workout entries on your device. Cloud recognition is a separate opt-in in Settings.'}</Text>
      <View style={s.spread}><Text style={s.body}>{step === 4 ? 'Microphone' : 'Speech access'}</Text><Text style={[s.body, permission.status === 'granted' && s.accent]} accessibilityLiveRegion="polite">{checking ? 'Checking…' : label(permission)}</Text></View>
      {permission.status === 'unavailable' && <Text style={s.muted}>{step === 4 ? 'No microphone is available in this browser or device.' : 'On-device recognition isn’t available here.'} Manual logging is still available.</Text>}
      {permission.status === 'denied' && <Text style={s.muted}>{Platform.OS === 'web' ? 'Change this site’s microphone access in browser settings, then check again.' : 'Allow access in device Settings, then return and check again.'}</Text>}
    </> : step === 7 ? <>
      <Text style={s.title} accessibilityRole="header">Voice & wake phrase</Text>
      <Text style={s.caption}>Audio may be sent to ElevenLabs.</Text>
      <VoicePicker disabled={saving} onPendingChange={setVoicePickerPending} />
    </> : <>
      <Text style={s.title} accessibilityRole="header">Setup</Text>
      <View style={s.card}>{([['Microphone', label(mic)], ['Speech recognition', label(speech)], ['Voice check', app.onboardingVoiceCheck ? 'Passed ✓' : 'Not checked'], ['Weight units', unit], ['Wake phrase', app.wakePhrase], ['ElevenLabs', app.cloud ? 'On' : 'Off']] as const).map(([name, value]) => <View key={name} style={s.spread}><Text style={[s.body, { flex: 1 }]}>{name}</Text><Text style={[s.body, { flexShrink: 1, maxWidth: '65%', textAlign: 'right' }, (value === 'Allowed' || value === 'Passed ✓') && s.accent]}>{value}</Text></View>)}</View>
      <View style={s.spread}><Text style={s.body}>Sound feedback</Text><Switch value={sound} onValueChange={setSound} accessibilityLabel="Sound feedback" trackColor={{ false: '#353538', true: colors.lime }} thumbColor={colors.text} /></View>
      <View style={s.spread}><Text style={s.body}>Haptics</Text><Switch value={preferences?.hapticsEnabled ?? true} onValueChange={value => { void updatePreferences({ hapticsEnabled: value }); }} accessibilityLabel="Haptic feedback" trackColor={{ false: '#353538', true: colors.lime }} thumbColor={colors.text} /></View>
    </>}
  </OnboardingFrame>;
}
const styles = StyleSheet.create({ unit: { flex: 1, minHeight: 150, justifyContent: 'center', alignItems: 'center', backgroundColor: '#101012', borderWidth: 1, borderColor: '#353538', borderRadius: 28 }, selected: { backgroundColor: '#17210A', borderColor: colors.lime } });
