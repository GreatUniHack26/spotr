import { coachRequest, defaultExerciseCatalogue, isWorkoutQuestion, parseCommandResult, planAction, planConversation,
  type Block, type CoachHistory, type Exercise, type PlanDraft, type Unit } from '@spotr/domain';

export const commandDiscarded = 'Command discarded.';
/** Spoken when a workout starts empty; the answer picks the plan day. */
export const greeting = 'Hey, what are we training today?';

export function workoutConversation(
  text: string, draft: PlanDraft | null, active: Block | undefined, focus: Exercise | undefined, history: CoachHistory, unit: Unit,
) {
  if (/(?:^|[.!?;,])\s*(?:(?:please|can you|could you)\s+)*log\b.*(?:[.!?;,]\s*(?:actually\s+)?|\s+actually\s+)(?:cancel|discard|don['’]?t save)(?:\s+(?:that(?: set)?|it|the set))?[.!?]*\s*$/is.test(text)) {
    return { discardedCommand: commandDiscarded } as const;
  }
  const explicitPlan = planConversation(text, draft, defaultExerciseCatalogue, { explicitOnly: true });
  if (explicitPlan) return { plan: explicitPlan } as const;
  const recommendation = coachRequest(text, active, focus, history, unit);
  if (recommendation) return { recommendation } as const;
  const plan = draft && planConversation(text, draft, defaultExerciseCatalogue);
  if (plan) return { plan } as const;
  const action = planAction(text);
  if (action?.kind === 'startAdvice' || action?.kind === 'futureAdvice') {
    const command = parseCommandResult({ text }, defaultExerciseCatalogue, unit);
    if (command && (!('intent' in command) || command.intent.kind === 'log')) return null;
    if (action.kind === 'futureAdvice') {
      return { questionReply: 'Nothing changed. Give the command again when you’re ready.' } as const;
    }
    return { questionReply: 'If you’re still recovering or unusually tired, consider resting. When you’re ready, tell me which day to start.' } as const;
  }
  if (action) return { action } as const;
  if (draft && isWorkoutQuestion(text) && !parseCommandResult({ text }, defaultExerciseCatalogue, unit)) {
    return { questionReply: 'That’s a question, not a plan entry. Tell me which exercise and targets you’d like to add.' } as const;
  }
  return null;
}
