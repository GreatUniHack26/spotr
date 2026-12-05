import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AudioProbe, { type ProbeStats, type StateEvent } from '../modules/audio-probe';
import { SessionGate, evaluateRun, newSessionId } from './session';

type Phase = 'idle' | 'listening' | 'paused';

async function ensurePermissions(): Promise<string> {
  if (Platform.OS === 'android') {
    const mic = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    // Denying notifications must not block capture; it only hides the controls (tested separately).
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return mic === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
  }
  const current = await AudioProbe.getMicrophonePermission();
  return current === 'undetermined' ? AudioProbe.requestMicrophonePermission() : current;
}

export default function App() {
  const gate = useRef(new SessionGate());
  const [phase, setPhase] = useState<Phase>('idle');
  const [permission, setPermission] = useState('unknown');
  const [stats, setStats] = useState<ProbeStats | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [speech, setSpeech] = useState({ total: 0, background: 0, lastDelayMs: 0 });
  const [error, setError] = useState<string | null>(null);

  const note = useCallback((line: string) => {
    const stamp = new Date().toISOString().slice(11, 19);
    setEvents((prev) => [`${stamp} ${line}`, ...prev].slice(0, 40));
  }, []);

  useEffect(() => {
    AudioProbe.getMicrophonePermission().then(setPermission).catch(() => setPermission('unknown'));
    const subs = [
      AudioProbe.addListener('onState', (e: StateEvent) => {
        // Final "stopped" events arrive after the gate closes; show them without counting a rejection.
        if (e.state === 'stopped' || gate.current.accept(e)) note(`${e.state} (${e.appState}${e.locked ? ', locked' : ''})`);
      }),
      AudioProbe.addListener('onStats', (e) => {
        if (gate.current.accept(e)) setStats(e);
      }),
      AudioProbe.addListener('onSpeech', (e) => {
        if (gate.current.recordSpeech(e, AppState.currentState ?? 'unknown', Date.now())) {
          const last = gate.current.delivered[gate.current.delivered.length - 1];
          setSpeech({ total: gate.current.delivered.length, background: gate.current.backgroundDeliveries(), lastDelayMs: last.delayMs });
        } else {
          note(`rejected late ${e.synthetic ? 'synthetic ' : ''}event from ${e.sessionId.slice(-8)}`);
        }
      }),
    ];
    const appSub = AppState.addEventListener('change', (s) => note(`js app state: ${s}`));
    return () => {
      subs.forEach((s) => s.remove());
      appSub.remove();
    };
  }, [note]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const granted = await ensurePermissions();
      setPermission(granted);
      if (granted !== 'granted') {
        setError('Microphone permission denied. Manual logging would continue in the real app.');
        return;
      }
      const id = newSessionId();
      // Open the gate before start resolves so the first events are not rejected.
      gate.current.begin(id);
      const result = await AudioProbe.start(id);
      setPhase('listening');
      note(`session ${id.slice(-8)} started, log ${result.logFile}`);
    } catch (e) {
      gate.current.end();
      setError(String(e));
    }
  }, [note]);

  const stop = useCallback(async (reason: 'pause' | 'end') => {
    const id = gate.current.sessionId;
    gate.current.end();
    if (id) {
      const summary = await AudioProbe.stop(id, reason);
      if ('elapsedSeconds' in summary) {
        setStats(summary);
        note(`run gate (2h target): ${evaluateRun(summary)}`);
      }
    }
    setPhase(reason === 'pause' ? 'paused' : 'idle');
  }, [note]);

  const staleTest = useCallback(async () => {
    const id = gate.current.sessionId;
    if (!id) return;
    await AudioProbe.injectLateCallback(id, 400);
    await stop('pause');
    note('stale test: injected 400 ms callback, then paused.');
    // The native drop happens after the session log closes, so read the counter back.
    setTimeout(() => {
      AudioProbe.snapshot().then((s) => {
        note(`stale test result: native staleDropped=${s.staleDropped}, synthetic delivered=${
          gate.current.delivered.filter((d) => d.synthetic).length} (expect >=1 and 0)`);
      });
    }, 800);
  }, [note, stop]);

  const share = useCallback(async () => {
    const dir = await AudioProbe.logDirectory();
    await Share.share({
      message: JSON.stringify({ stats, speech, rejectedByJs: gate.current.rejected, logDirectory: dir }, null, 2),
    });
  }, [stats, speech]);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>Audio spike (MVP-065)</Text>
        <Text style={styles.muted}>Level-only capture. No audio is saved. Permission: {permission}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.row}>
          {phase !== 'listening' ? (
            <Button label={phase === 'paused' ? 'Resume (new session)' : 'Start workout'} onPress={start} />
          ) : (
            <>
              <Button label="Pause" onPress={() => stop('pause')} />
              <Button label="End" onPress={() => stop('end')} />
            </>
          )}
        </View>
        <View style={styles.row}>
          {phase === 'listening' ? <Button label="Stale-callback test" onPress={staleTest} secondary /> : null}
          <Button label="Share summary" onPress={share} secondary />
        </View>

        <Text style={styles.heading}>Capture</Text>
        {stats ? (
          <View style={styles.grid}>
            <Stat k="Elapsed" v={`${stats.elapsedSeconds}s`} />
            <Stat k="Coverage" v={`${(stats.coverage * 100).toFixed(1)}%`} />
            <Stat k="Gaps / max" v={`${stats.gaps} / ${stats.maxGapMs}ms`} />
            <Stat k="Stalls" v={String(stats.stalls)} />
            <Stat k="Interruptions" v={`${stats.interruptions} (${stats.restarts} restarts)`} />
            <Stat k="Level avg / peak" v={`${stats.avgDb} / ${stats.peakDb} dBFS`} />
            <Stat k="Route" v={stats.route} />
            <Stat k="App / locked" v={`${stats.appState} / ${stats.locked ? 'yes' : 'no'}`} />
            <Stat k="Battery" v={`${Math.round(stats.batteryLevel * 100)}% ${stats.batteryState}`} />
            <Stat k="Thermal" v={String(stats.thermal)} />
            <Stat k="Stale dropped" v={String(stats.staleDropped)} />
          </View>
        ) : (
          <Text style={styles.muted}>No session yet.</Text>
        )}

        <Text style={styles.heading}>Speech segments delivered to JS</Text>
        <Text>
          {speech.total} total, {speech.background} while backgrounded/locked, last delay {speech.lastDelayMs} ms,
          {' '}{gate.current.rejected} rejected by JS gate
        </Text>

        <Text style={styles.heading}>Events</Text>
        {events.map((line, i) => (
          <Text key={`${i}-${line}`} style={styles.event}>{line}</Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Button({ label, onPress, secondary }: { label: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, secondary && styles.secondary]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.muted}>{k}</Text>
      <Text style={styles.value}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  body: { padding: 16, gap: 8 },
  title: { fontSize: 22, fontWeight: '700' },
  heading: { fontSize: 16, fontWeight: '600', marginTop: 12 },
  muted: { color: '#666' },
  error: { color: '#b00020' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  button: { backgroundColor: '#1b5e20', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8 },
  secondary: { backgroundColor: '#eee' },
  buttonText: { color: '#fff', fontWeight: '600' },
  secondaryText: { color: '#222' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '48%', padding: 8, borderRadius: 6, backgroundColor: '#f5f5f5' },
  value: { fontWeight: '600' },
  event: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12 },
});
