import { coachRequest, defaultExerciseCatalogue, planAction, planConversation,
  type Block, type CoachHistory, type Exercise, type PlanDraft, type Unit } from '@spotr/domain';

export function workoutConversation(
  text: string, draft: PlanDraft | null, active: Block | undefined, focus: Exercise | undefined, history: CoachHistory, unit: Unit,
) {
  const explicitPlan = planConversation(text, draft, defaultExerciseCatalogue, { explicitOnly: true });
  if (explicitPlan) return { plan: explicitPlan } as const;
  const recommendation = coachRequest(text, active, focus, history, unit);
  if (recommendation) return { recommendation } as const;
  const plan = draft && planConversation(text, draft, defaultExerciseCatalogue);
  if (plan) return { plan } as const;
  const action = planAction(text);
  return action ? { action } as const : null;
}
