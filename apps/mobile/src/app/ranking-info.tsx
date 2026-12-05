import { strengthBenchmarks } from '@spotr/domain';
import { Link, Redirect } from 'expo-router';
import { Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Back, Screen, s } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';

export default function RankingInfo() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  return <Screen><Back href="/profile" label="Profile" />
    <Text style={s.title} accessibilityRole="header">How rankings work</Text>
    <Text style={s.body}>Ranks compare a representative lift with published Strength Level bodyweight-ratio standards for male or female lifters. They are estimates against that reference community, not live global positions, general-population percentiles or medical assessments.</Text>
    <Text style={s.muted}>Strength Level publishes community-derived standards, not peer-reviewed population norms. Age is not adjusted. A representative lift is a proxy, not a measurement of an entire muscle group.</Text>
    <Text style={s.heading}>Your score</Text><Text style={s.muted}>We use your best eligible set from completed workouts in the last 90 days. Working and failure sets of 1–10 reps count. Warm-ups, planned sets, sets needing review, bodyweight-only and unsupported exercises do not establish ranks.</Text>
    <Text style={s.muted}>One rep uses the logged weight. For 2–10 reps, estimated one-rep max uses the Epley formula: weight × (1 + reps ÷ 30). It is divided by your current saved bodyweight. Weights include the bar. Different equipment and exercise variants are not interchangeable.</Text>
    <Text style={s.heading}>Reference tiers</Text><Text style={s.muted}>Beginner: 5th percentile · Novice: 20th · Intermediate: 50th · Advanced: 80th · Elite: 95th. We show the highest threshold reached, not an invented precise percentile between thresholds.</Text>
    <Text style={s.heading}>Sources</Text>
    {strengthBenchmarks.map(item => <View key={item.slug} style={s.gap}><Text style={s.body}>{item.name}</Text><Link style={[s.accent, { paddingVertical: 14 }]} href={`https://strengthlevel.com/strength-standards/${item.slug}/kg`}>View published standard ↗</Link></View>)}
    <Text style={s.heading}>Muscle totals</Text><Text style={s.muted}>Primary muscle tags come from Free Exercise DB, with curated tags for supported Spotr exercises. Compound lifts can count toward multiple primary groups. Unmapped custom exercises still appear in history. Muscle volume is external weight × reps; it does not include body mass. Bodyweight and comparison details stay locally on this device.</Text>
  </Screen>;
}
