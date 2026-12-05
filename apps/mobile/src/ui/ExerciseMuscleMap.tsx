import { exerciseMuscleRegions } from '@spotr/domain/exerciseMuscleRegions';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';
import Svg, { Path } from 'react-native-svg';
import { colors } from './components';

const sides = [
  { viewBox: '0 0 724 1448', parts: bodyFront },
  { viewBox: '724 0 724 1448', parts: bodyBack },
];

export const ExerciseMuscleMap = memo(function ExerciseMuscleMap({ id }: { id: string }) {
  const [primary, secondary] = exerciseMuscleRegions(id);
  const regions = (slugs: readonly string[]) => slugs.join(', ').replaceAll('-', ' ');
  const label = primary.length
    ? `Muscle map. Primary: ${regions(primary)}.${secondary.length ? ` Secondary: ${regions(secondary)}.` : ''}`
    : 'Muscle map. No muscle data.';
  return <View style={styles.frame} accessible accessibilityRole="image" accessibilityLabel={label}>
    <View style={styles.maps} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {sides.map(({ viewBox, parts }) => <Svg key={viewBox} width={28} height={56} viewBox={viewBox}>
        {parts.flatMap(({ slug, path }) => {
          if (!slug || !path) return [];
          const fill = primary.some(region => region === slug) ? colors.lime
            : secondary.some(region => region === slug) ? '#57A99B' : '#53535A';
          const paths = [path.common, path.left, path.right].flatMap(part => part ?? []);
          return paths.map(d => <Path key={d} d={d} fill={fill} />);
        })}
      </Svg>)}
    </View>
  </View>;
});

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 3 },
  maps: { flexDirection: 'row' },
});
