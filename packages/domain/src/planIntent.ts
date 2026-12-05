export const planNoun = /\b(?:plan|routine|(?:weekly|\d+[- ]day) workout schedule)\b/i;
export const planForMe = /^(?:(?:a|the)\s+)?(?:(?:workout|training)\s+)?(?:plan|routine)\s+for me\b/i;
const createVerb = 'create|make|build|design|set up|put together|plan out|save|give me';
const requestPrefix = "(?:(?:can|could|would|will) you\\s+(?:please\\s+)?|let['’]s\\s+)?";
const addressedRequest = new RegExp(`^(?:please\\s+)?(?:${requestPrefix}(?:help me (?:with|(?:to )?(?:${createVerb}))|(?:${createVerb}))|i (?:need|want|would like)|i['’]d like)\\b`, 'i');
const question = /^(?:how|what|which|can|could|would|will|should|do)\b/i;
export const mentionsCreation = new RegExp(`\\b(?:${createVerb}|created|made|built|designed|saved)\\b.*${planNoun.source}`, 'i');

export function requestsPlan(text: string) {
  return planNoun.test(text) && (addressedRequest.test(text) || planForMe.test(text));
}

export function isPlanCreationQuestion(raw: string) {
  const text = raw.trim();
  return requestsPlan(text) || (question.test(text) && mentionsCreation.test(text));
}
