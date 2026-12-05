export const planNoun = /\b(?:plan|routine|program|(?:workout|training|ppl|upper[\s/-]+lower)\s+split|(?:weekly|\d+[- ]day) workout schedule)\b/i;
export const routineEditReference = /\s+(?:(?:in|to|from)\s+)?(?:(?:my|the|this|our)\s+(?:routine|plan)\b(?:\s+(.+))?|routine\s+(.+))$/i;
export const singleSetCount = '(?:a|one|1)';
export const describesPlanForMe = new RegExp(`^(?:(?:a|the)\\s+)?(?:(?:workout|training)\\s+)?${planNoun.source}\\s+for me\\b`, 'i');
const createVerb = 'create|make|build|design|set up|put together|plan(?: out)?|suggest|save|give me';
const requestPrefix = "(?:(?:can|could|would|will) you\\s+(?:please\\s+)?|let['’]s\\s+)?";
const addressedRequest = new RegExp(`^(?:please\\s+)?(?:${requestPrefix}(?:help me (?:with|(?:to )?(?:${createVerb}))|(?:${createVerb}))|i (?:need|want|would like)|i['’]d like)\\b`, 'i');
const question = /^(?:how|what|which|can|could|would|will|should|do)\b/i;
export const loggingRequest = new RegExp(`^(?:(?:i\\s+(?:want|need|would like)\\s+to|i['’]d\\s+like\\s+to|(?:can|could|would|will) you|let['’]s)\\s+)?(?:please\\s+)?(?:log|record|track|add\\s+${singleSetCount}\\s+set)\\b`, 'i');
const planDirectObject = new RegExp(`^\\s+(?:(?:a|the|my|our|this|that)\\s+)?(?:(?:workout|training)\\s+)?${planNoun.source}(?!\\s+(?:results|history|log|progress)\\b)`, 'i');
export const mentionsCreation = new RegExp(`\\b(?:${createVerb}|created|made|built|designed|saved)\\b.*${planNoun.source}`, 'i');

export function requestedPlanEnd(text: string) {
  const loggingPrefix = loggingRequest.exec(text)?.[0];
  if (loggingPrefix) {
    const object = planDirectObject.exec(text.slice(loggingPrefix.length));
    return object ? loggingPrefix.length + object[0].length : undefined;
  }
  const prefix = addressedRequest.exec(text)?.[0];
  if (!prefix) return;
  const noun = planNoun.exec(text.slice(prefix.length));
  if (noun) return prefix.length + noun.index + noun[0].length;
}

export function isPlanCreationQuestion(raw: string) {
  const text = raw.trim();
  return requestedPlanEnd(text) !== undefined || (!loggingRequest.test(text) && question.test(text) && mentionsCreation.test(text));
}
