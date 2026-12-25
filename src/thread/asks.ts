/** Words people open with that say nothing about what they want, such as "perfect," or "ok so". */
const OPENERS =
  /^(ok(ay)?|cool|great|perfect|nice( work| one)?|thanks( a lot| so much)?|thank you|awesome|amazing|alright|hey( there)?|hi|hello|so|and|but|also|well|h+m+|wait|sorry|yes|yeah|yep|no|sweet|got it|love (it|this)|looks (good|great)|good( job| work)?|quick question|question|btw|by the way|actually|just curious|curious)\b[\s,.:;!-]*/i;

/** A sentence without the words it opens with that say nothing about what it wants. */
export function withoutOpeners(sentence: string): string {
  let said = sentence.trim();
  for (let open; (open = said.match(OPENERS)) && open[0]; ) said = said.slice(open[0].length);
  return said;
}

/** Verbs that ask for work when a sentence starts with one, or joins one on. */
const VERB =
  "add|make|change|fix|remove|delete|update|rename|move|use|set|put|create|write|build|implement|replace|refactor|show|hide|turn|let|try|run|install|convert|clean|bump|revert|undo|merge|split|style|center|centre|align|keep|stop|start|give|do(?! (you|we|i|they)\\b)|redo|apply|swap|allow|support|bring|get|improve|polish|finish|continue|extract|wire|connect|drop";
const IMPERATIVE = new RegExp(`^(please\\s+)?(${VERB})\\b`, "i");
const JOINED = new RegExp(`(,|\\band|\\bthen|\\bso)\\s+(please\\s+)?(${VERB})\\b`, "i");

/** "Can you…", which asks for work, unless it asks to be told something. */
const REQUEST = /^(can|could|would|will) (you|we)\b|^please\b|^(how|what) about\b|^(let's|lets)\b/i;
const TELL =
  /^((can|could|would|will) you (please )?|please )?(tell me|explain (to me|how|why|what|this|that|it|the)|walk me through|show me (how|why|what|where|which)|help me understand|clarify|remind me|confirm (that|if|whether)|summari[sz]e what|let me know)\b/i;
const WONDER = /^(i'?m|i am|i was|im) (wondering|curious|not sure|unsure|confused)\b|^i (wonder|don'?t (know|understand|get))\b|^any (idea|chance|way)\b/i;
/** Asked for words to be written into the project, rather than said. */
const INTO = /\bin (the|a|my) (readme|docs?|documentation|comments?|changelog|guide|page|ui|app|tooltip)\b/i;

/** How a question starts when it has no question mark. The word after "when" and "where" has to turn it into one,
 *  since "When the user is signed out, show a banner" asks for work. */
const ASKING = [
  /^(what|who|where|how|when|why)('?s|'?re)\s/i,
  /^(what|why|how|who|whose|which)(\s+[^\s,]+){0,3}?\s+(is|are|was|were|do|does|did|has|have|had|can|could|should|would|will|to|am)\b/i,
  /^(when|where) (is|are|was|were|do|does|did|has|have|can|could|should|would|will|to)\b/i,
  /^how (many|much|long|often|far|come|big|fast)\b/i,
  /^(is|are|was|were|does|did|has|am|isn'?t|aren'?t|doesn'?t|didn'?t)\b/i,
  /^(do|have|don'?t) (you|we|i|they)\b/i,
  /^(can|could|should|would|shall|will|may|must) (i|it|this|that|they|the|there|these|those)\b/i,
];

/** Words that say something should be different, in a sentence that isn't a question. */
const WANTS = /\b(should|shouldn'?t|must|needs?|want|wants|wanted|would like|i'd like|instead|rather|please|wrong|broken|bug|doesn'?t work|isn'?t working|too (big|small|much|dark|light|slow))\b/i;

const isAsk = (said: string): boolean => {
  if (JOINED.test(said)) return false;
  if (TELL.test(said)) return !INTO.test(said);
  if (REQUEST.test(said) || IMPERATIVE.test(said)) return false;
  if (/^what (i|we) (want|need|would like)\b/i.test(said)) return false;
  return /\?["')\]]*$/.test(said) || WONDER.test(said) || ASKING.some((form) => form.test(said));
};

/** A sentence beside a question that asks for nothing itself, such as "I'm on Windows." */
const isAside = (said: string): boolean =>
  !IMPERATIVE.test(said) &&
  !REQUEST.test(said) &&
  !WANTS.test(said) &&
  (!/\s/.test(said) || /^(i|i'm|im|i've|we|we're|it|it's|its|this|that|that's|there|there's|the|my|everything|all)\b/i.test(said));

/**
 * Whether a message only asks something, such as "Perfect. What can I run to test this?", so Shoji answers it without
 * planning or building. A request that ends in a question mark, such as "can you make it blue?", is still a
 * request, and so is a question with a request beside it. In doubt it's a request: Build answers a question it's
 * handed and stops there, but an answer can't make a change.
 */
export function readsAsQuestion(text: string): boolean {
  const all = text.trim();
  if (!all || all.length > 800) return false;
  let asks = false;
  for (const sentence of all.split(/(?<=[.!?])\s+|\n+/)) {
    const said = withoutOpeners(sentence);
    if (!said) continue;
    if (isAsk(said)) asks = true;
    else if (!isAside(said)) return false;
  }
  return asks;
}
