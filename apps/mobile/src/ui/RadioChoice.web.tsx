import type { ComponentProps, ComponentType, KeyboardEvent } from 'react';
import { MotionPressable } from './motion';
import type { RadioChoiceProps } from './RadioChoice.tsx';

// React Native Web supports these DOM props; native uses RadioChoice.tsx.
const WebPressable = MotionPressable as unknown as ComponentType<Omit<ComponentProps<typeof MotionPressable>, 'onKeyDown'> & {
  dataSet: Record<string, string>;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}>;

export function RadioChoice({ group, tabStop, checked, onSelect, disabled, ...props }: RadioChoiceProps) {
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === ' ') {
      event.preventDefault();
      if (!checked && !event.repeat) event.currentTarget.click();
      return;
    }
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const choices = Array.from(event.currentTarget.ownerDocument.querySelectorAll<HTMLElement>('[data-spotr-radio-group]'))
      .filter(node => node.dataset.spotrRadioGroup === group && node.getAttribute('aria-disabled') !== 'true' && node.getClientRects().length > 0);
    if (!choices.length) return;
    const index = choices.indexOf(event.currentTarget);
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (index + direction + choices.length) % choices.length;
    const target = choices[next];
    target.focus();
    if (target.getAttribute('aria-checked') !== 'true') target.click();
  }
  return <WebPressable {...props} disabled={disabled} accessibilityRole="radio" aria-checked={checked}
    accessibilityState={{ ...props.accessibilityState, checked }} dataSet={{ spotrRadioGroup: group }}
    tabIndex={disabled ? -1 : (tabStop ?? checked) ? 0 : -1} onKeyDown={keyDown} onPress={onSelect} />;
}
