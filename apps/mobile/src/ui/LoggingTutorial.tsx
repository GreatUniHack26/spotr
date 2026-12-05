import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, colors, s } from './components';
import { feedback } from './haptics';
import { MotionEntry } from './motion';
import { loggingExamples } from './onboarding';

export function LoggingTutorial() {
  const [stage, setStage] = useState(0);
  const example = loggingExamples[stage === 3 ? 1 : 0];
  const reps = stage === 2 ? 7 : example.reps;
  const quotes = [loggingExamples[0].text, 'That was 7 reps.', loggingExamples[1].text];
  return <View style={s.gap}>
    <View style={s.spread}><Text style={s.caption}>INTERACTIVE PREVIEW</Text><Text style={s.caption}>{Math.min(stage + 1, 3)} / 3</Text></View>
    <MotionEntry trigger={stage} style={s.card}>
      <Text style={s.heading}>{stage === 0 ? 'Log a set' : stage === 1 ? 'Correct a set' : stage === 2 ? 'Switch exercises' : 'Preview complete'}</Text>
      {stage < 3 && <Text style={[s.body, { fontSize: 22, lineHeight: 30 }]}>“{quotes[stage]}”</Text>}
      <View style={s.divider} />
      <Text style={s.body}>{example.exercise}</Text>
      <View style={styles.row}><Text style={[s.caption, { width: 36 }]}>{stage ? '1' : 'New'}</Text><Text style={[s.heading, s.numbers, stage > 0 && s.accent]}>{example.weight} kg × {reps}</Text><Text style={s.accent}>{stage ? '✓' : ''}</Text></View>
      {stage === 3 && <Text style={s.caption}>Bench press remains in your workout.</Text>}
    </MotionEntry>
    <Button secondary label={stage === 0 ? 'Log example' : stage === 1 ? 'Update reps' : stage === 2 ? 'Switch exercise' : 'Replay preview'} onPress={() => { setStage((stage + 1) % 4); feedback('success'); }} />
  </View>;
}
const styles = StyleSheet.create({ row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#B4F22E0D', borderBottomWidth: 1, borderColor: colors.line } });
