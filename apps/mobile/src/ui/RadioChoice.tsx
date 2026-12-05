import type { ComponentProps } from 'react';
import { MotionPressable } from './motion';

export type RadioChoiceProps = Omit<ComponentProps<typeof MotionPressable>, 'onPress' | 'accessibilityRole' | 'aria-checked'> & {
  group: string;
  checked: boolean;
  tabStop?: boolean;
  onSelect: () => void;
};

export function RadioChoice({ group: _group, tabStop: _tabStop, checked, onSelect, ...props }: RadioChoiceProps) {
  return <MotionPressable {...props} accessibilityRole="radio" aria-checked={checked}
    accessibilityState={{ ...props.accessibilityState, checked }} onPress={onSelect} />;
}
