import type { ViewStyle } from 'react-native';

/** Shared light direction: a lit top edge, dark lower rim and soft ground shadow. */
export const surfaces = {
  card: {
    backgroundColor: '#191B20', borderWidth: 1, borderColor: '#30343C', borderTopColor: '#484D57',
    borderBottomColor: '#0C0D10', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 8px 22px rgba(0,0,0,0.35)',
  } satisfies ViewStyle,
  inset: {
    backgroundColor: '#0C0E11', borderWidth: 1, borderColor: '#292D34',
    boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.65), 0 1px 0 rgba(255,255,255,0.05)',
  } satisfies ViewStyle,
};
