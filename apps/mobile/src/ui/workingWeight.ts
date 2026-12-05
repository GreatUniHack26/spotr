import type { Block, Intent, WorkingWeight } from '@spotr/domain';

export const workingWeightKey = 'spotr.workingWeight.v1';
type BlockWeight = WorkingWeight & { blockId: string };
export type WorkingWeightConfirmation = { weight: BlockWeight; exercise: string };
type WeightAction = BlockWeight & { commandId?: string };
export type SavedWorkingWeight = WeightAction & { previous?: WeightAction[] };
export type SavedWorkingWeights = readonly SavedWorkingWeight[];

function validWeight(value: BlockWeight | null): value is BlockWeight {
  return !!value && typeof value.blockId === 'string' &&
      (value.weight?.unit === 'kg' || value.weight?.unit === 'lb') &&
      Number.isFinite(value.weight.value) && value.weight.value > 0 &&
      Number.isFinite(value.rir) && value.rir >= 0 && value.rir <= 4;
}

function parseWeight(value: SavedWorkingWeight | null): SavedWorkingWeight | null {
  if (!validWeight(value)) return null;
  const { commandId, previous, ...weight } = value;
  return typeof commandId === 'string' && Array.isArray(previous) && previous.every(validWeight) ? value : weight;
}

export function parseSavedWorkingWeights(raw: string | null): SavedWorkingWeights {
  try {
    const value = JSON.parse(raw ?? 'null') as SavedWorkingWeight | SavedWorkingWeight[] | null;
    return (Array.isArray(value) ? value : [value]).flatMap(item => {
      const weight = parseWeight(item);
      return weight ? [weight] : [];
    });
  } catch {
    return [];
  }
}

export function workingWeightFor(
  weights: SavedWorkingWeights, blockId: string | undefined, blocks: readonly Pick<Block, 'id' | 'exercise_id'>[] = [],
): SavedWorkingWeight | null {
  const exerciseId = blocks.find(block => block.id === blockId)?.exercise_id;
  if (!exerciseId) return weights.find(weight => weight.blockId === blockId) ?? null;
  const matchingBlocks = new Set(blocks.filter(block => block.exercise_id === exerciseId).map(block => block.id));
  return weights.filter(weight => matchingBlocks.has(weight.blockId)).at(-1) ?? null;
}

export function replaceWorkingWeight(weights: SavedWorkingWeights, blockId: string, next: SavedWorkingWeight | null): SavedWorkingWeights {
  const remaining = weights.filter(weight => weight.blockId !== blockId && weight.blockId !== next?.blockId);
  return next ? [...remaining, next] : remaining;
}

export function recordWorkingWeight(weight: BlockWeight, previous: SavedWorkingWeight | null, commandId: string): SavedWorkingWeight {
  if (!previous) return { ...weight, commandId, previous: [] };
  const { previous: earlier = [], ...priorWeight } = previous;
  return { ...weight, commandId, previous: [priorWeight, ...earlier] };
}

export function undoWorkingWeight(
  intent: Intent, weight: SavedWorkingWeight | null, blockId: string | undefined, commandId: string | undefined,
): SavedWorkingWeight | null | undefined {
  if (intent.kind !== 'undo' || intent.target === 'set' || !weight?.previous ||
    weight.blockId !== blockId || weight.commandId !== commandId) return undefined;
  const [previous, ...earlier] = weight.previous;
  return previous ? { ...previous, ...(previous.commandId && { previous: earlier }) } : null;
}

export function describeWorkingWeightConfirmation({ weight: { weight }, exercise }: WorkingWeightConfirmation) {
  return `${weight.value} ${weight.unit} is unusually high for ${exercise}. Set it as your working weight?`;
}
