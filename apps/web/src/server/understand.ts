// Turns a spoken workout sentence into structured actions with Claude Haiku 5.5. Used by
// POST /api/voice/understand when the app's own patterns can't read what the user said
// ("another set, did 85 for six, log that", "10 reps two sets 85 each"). Text only, never
// audio, and only sentences the app already heard the wake phrase in.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

export const WorkoutContext = z.object({
  unit: z.enum(['kg', 'lb']),
  workoutName: z.string().max(80).nullable(),
  activeExercise: z.string().max(80).nullable(),
  /** Each exercise in the workout so far with its sets, e.g. "Bench Press: 80kg x8, 85kg x6 (1 planned left)". */
  exercises: z.array(z.string().max(200)).max(30),
  lastSet: z.string().max(80).nullable(),
  /** What Spotr just asked, if it's waiting for an answer ("How many reps?"). */
  awaiting: z.string().max(80).nullable(),
  /** The last few workouts before this one, newest first: "Pull (2 days ago): Weighted Pull-up 15kg x10, 25kg x9; ...". */
  recentWorkouts: z.array(z.string().max(600)).max(5).default([]),
});
export type WorkoutContext = z.infer<typeof WorkoutContext>;

const Action = z.object({
  type: z.enum(['log', 'start', 'question', 'answer', 'finish', 'undo', 'focus', 'discard', 'new_workout', 'restore', 'remove_exercise', 'none']),
  exercise: z.string().nullable(),
  reps: z.number().int().nullable(),
  weight: z.number().nullable(),
  unit: z.enum(['kg', 'lb']).nullable(),
  sets: z.number().int().nullable(),
  question: z.enum(['sets_done', 'sets_left', 'last_set', 'next_exercise', 'workout_summary']).nullable(),
  /** For answer: what Spotr says, one or two short spoken sentences. */
  reply: z.string().nullable(),
});
export const Understood = z.object({ actions: z.array(Action).max(6) });
export type Understood = z.infer<typeof Understood>;

const system = `You read what a lifter says to their workout logger mid-workout and return the actions to take.
Naming: a workout (also "day", "session") is the whole training session, e.g. pull day; an exercise is one movement in it (pull-ups, rows); a set is one round. Lifters mix these up when talking: "this workout" said about what they're doing right now can mean the current exercise. When removing something and it's unclear which is meant, choose the smaller scope (the exercise) - the whole session only when they clearly say the whole thing ("the whole workout", "today", "the session", "everything", "start over").
Speech comes from on-device recognition, so expect misheard words: "trips", "traps", "wraps", "raps" mean reps; "keys", "kilos", "kg" mean kilograms.
A workout has several exercises one after another (e.g. a push day: bench press, then pec deck, then tricep pushdown). Use the workout context: "same again", "another one", "same exercise" refer to the active exercise; a set with no exercise named is for the active exercise; naming a different exercise ("now pec deck", "did pec deck 50 for 10", "moving to triceps") means switching to it - start it, and log the set on it if one was said; "back to bench" means the earlier exercise. A missing weight on a repeat means the last set's weight on that exercise.
The lifter talks naturally and is mid-conversation with you; much of what you hear is chatter or talk to other people - return none for that rather than guessing.
Actions:
- log: a completed set. Fill exercise (or null for the active one), reps, weight (null if bodyweight or not said and not inferable), unit, sets (how many identical sets, 1 by default).
- start: the user is moving to an exercise. exercise = its common name (e.g. "Tricep Pushdown", "Bench Press").
- question: they ask about the workout. question = sets_done | sets_left | last_set | next_exercise (exercise if named), or workout_summary for the whole workout so far ("what have I done", "what's my workout").
- answer: a coaching question the other types don't cover. reply = what to say out loud: at most two short sentences and 30 words, no lists or markdown. Start with the advice itself - never restate their problem (not "The cable station is taken.") - and skip history recaps unless asked. Use recentWorkouts for history ("what did I do on pull-ups last time" -> the sets from the last session that had them) and for weights. A machine or bench is busy / taken / full -> suggest one or two swaps that train the same muscles with equipment usually free, each with a starting weight from their history, e.g. "Try a seated cable row, about 50 kilos, or a chest-supported dumbbell row with 22s." "What weight should I do" -> the next step up from their last session (progressive overload), with reps. Never make up history they don't have; say so briefly.
- focus: they say what they're training today, usually answering "What are we training today?" (push, pull, legs, upper, chest and back...). exercise = the focus as a short title, e.g. "Pull". Recognition mishears these ("pool" is pull).
- finish: they say the workout is over. undo: they want the last set removed.
- remove_exercise: remove one exercise and its sets from today ("remove the bench", "take off barbell curls", and "remove this workout" when it's unclear). exercise = its name, or null for the current one. Recognition mangles names ("barber car" may be barbell curl): pick the closest exercise in the context.
- discard: ONLY when they clearly mean the whole session ("remove the whole workout", "delete today", "scrap this session", "start over from scratch"). new_workout: a fresh session ("start a new workout", "new session", "new day"). "Delete today's workout and start a new one" is discard then new_workout.
- restore: they want a removed session back ("bring back my last workout", "undo removing the session").
- undo: only the last set.
- none: chatter, or nothing to act on.
Several actions are allowed (e.g. start an exercise and log a set). Never invent numbers that weren't said or implied by context.`;

export function claudeUnderstand(client = new Anthropic()) {
  return async (text: string, raw: unknown): Promise<Understood | null> => {
    const parsed = WorkoutContext.safeParse(raw);
    if (!parsed.success) return null;
    const context = parsed.data;
    const response = await client.messages.parse({
      model: 'claude-haiku-5-5',
      max_tokens: 1500,
      thinking: { type: 'disabled' },
      system,
      messages: [{ role: 'user', content: `Workout context:\n${JSON.stringify(context)}\n\nThe lifter said: "${text}"` }],
      output_config: { effort: 'low', format: zodOutputFormat(Understood) },
    }, { timeout: 5000, maxRetries: 1 });
    if (response.stop_reason === 'refusal' || !response.parsed_output) return { actions: [{ ...noAction }] };
    return response.parsed_output;
  };
}

const noAction = { type: 'none', exercise: null, reps: null, weight: null, unit: null, sets: null, question: null, reply: null } as const;
