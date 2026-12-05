import { defaultExerciseCatalogue } from './exercises.ts';
import type { PlanExercise, WorkoutPlan } from './plan.ts';

export const routineSplits = ['Full body', 'Push / Pull / Legs', 'Upper / Lower'] as const;
export type RoutineSplit = typeof routineSplits[number];
export const routineStyles = ['Rep range', 'Failure'] as const;
export type RoutineStyle = typeof routineStyles[number];
export const defaultRestSeconds = 120;
export const failureSafety = 'Use controlled form and stop when you cannot complete another clean rep. Failure training is optional.';
export const routineStyleTargets: Record<RoutineStyle, Pick<PlanExercise, 'sets' | 'reps' | 'maxReps' | 'failure'>> = {
  'Rep range': { sets: 3, reps: 8, maxReps: 12, failure: false },
  Failure: { sets: 2, reps: undefined, maxReps: undefined, failure: true },
};

const chest = 'Machine Bench Press', back = 'Seated Cable Rows', pull = 'Wide-Grip Lat Pulldown';
const squat = 'Leg Press', hamstrings = 'Seated Leg Curl', core = 'Cable Crunch';
const shoulders = 'Side Lateral Raise', triceps = 'Triceps Pushdown', biceps = 'Dumbbell Bicep Curl';
const templates: Record<RoutineSplit, [string, string[]][]> = {
  'Full body': [['Full body', [squat, chest, back, hamstrings, pull, core]]],
  'Push / Pull / Legs': [
    ['Push', [chest, 'Incline Dumbbell Press', shoulders, triceps]],
    ['Pull', [pull, back, 'Face Pull', biceps]],
    ['Legs', [squat, hamstrings, 'Leg Extensions', 'Seated Calf Raise', core]],
  ],
  'Upper / Lower': [
    ['Upper', [chest, back, pull, shoulders, biceps, triceps]],
    ['Lower', [squat, hamstrings, 'Leg Extensions', 'Seated Calf Raise', core]],
  ],
};

export function routinePreset(split: RoutineSplit, style: RoutineStyle): WorkoutPlan {
  return {
    name: split,
    days: templates[split].map(([name, exerciseNames]) => ({
      name, exercises: exerciseNames.map(name => {
        const exercise = defaultExerciseCatalogue.find(item => item.name === name);
        if (!exercise) throw new Error(`Missing preset exercise: ${name}.`);
        return {
          exercise, restSeconds: defaultRestSeconds, ...routineStyleTargets[style],
        };
      }),
    })),
  };
}
