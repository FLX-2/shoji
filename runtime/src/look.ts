import fs from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import type { Comparison } from "./compare";

/** The review's look score a change must reach. Under it, the review's visual notes go back to Build. */
export const LOOK_BAR = 8;

/** The widths Review sees: the narrowest and the widest, which between them show most of what breaks. */
const REVIEW_WIDTHS = [360, 1280];

/** What Review is shown of the running app. */
export interface Shown {
  /** Each screenshot with a line naming it. Empty when there's nothing to show. */
  blocks: Anthropic.ContentBlockParam[];
  /** Every page came out the same, pixel for pixel, as before the change. */
  same: boolean;
}

/**
 * The pages before and after the change, as images with a line naming each, for Review to judge the look. A page
 * that didn't change is shown once and said to be the same. Errors only the changed page reports come with it.
 */
export function lookBlocks(comparison: Comparison): Shown {
  const blocks: Anthropic.ContentBlockParam[] = [];
  let pairs = 0;
  let same = 0;
  const add = (label: string, data: string) =>
    blocks.push(
      { type: "text", text: label },
      { type: "image", source: { type: "base64", media_type: "image/png", data } },
    );
  for (const page of comparison.pages) {
    for (const shot of page.shots) {
      if (!REVIEW_WIDTHS.includes(shot.width)) continue;
      const before = read(shot.before);
      const after = read(shot.after);
      if (!after) continue;
      pairs++;
      if (before === after) {
        same++;
        add(`${page.path} at ${shot.width}px, exactly the same before and after the change:`, after);
        continue;
      }
      if (before) add(`${page.path} at ${shot.width}px, before the change:`, before);
      add(`${page.path} at ${shot.width}px, after the change:`, after);
    }
    if (page.errors?.length)
      blocks.push({
        type: "text",
        text: `Errors ${page.path} reports after the change and didn't before:\n${page.errors.map((e) => `- ${e}`).join("\n")}`,
      });
  }
  return pairs ? { blocks, same: same === pairs } : { blocks: [], same: false };
}

function read(file: string | undefined): string | undefined {
  if (!file) return undefined;
  try {
    return fs.readFileSync(file).toString("base64");
  } catch {
    return undefined;
  }
}

/** The score on the review's LOOK: line, such as "LOOK: 7/10", when it gave one. */
export function lookScore(review: string): number | undefined {
  const found = review.match(/^\s*LOOK:\s*(\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*10\b/im);
  if (!found) return undefined;
  const score = Number(found[1]);
  return score >= 0 && score <= 10 ? score : undefined;
}

/**
 * A review that approves a change but scores its look under the bar asks for fixes after all, so the person,
 * the fix round and Receipts all read the same verdict.
 */
export function holdToLook(review: string): string {
  const score = lookScore(review);
  if (score === undefined || score >= LOOK_BAR || !/^\s*VERDICT:\s*APPROVE/i.test(review)) return review;
  return review.replace(/^\s*VERDICT:\s*APPROVE\w*/i, "VERDICT: FIX");
}

/** The review with its verdict first, where the rest of Shoji reads it. One that has used the app may write a line or
 *  two before it. */
export function verdictFirst(review: string): string {
  if (/^\s*VERDICT:/i.test(review)) return review;
  const verdict = review.match(/^[ \t*]*(VERDICT:[ \t*]*(?:APPROVE|FIX)\w*)[ \t*]*$/im);
  if (!verdict) return review;
  return `${verdict[1].replace(/\*/g, "")}\n${review.replace(verdict[0], "").trim()}`;
}

const SEEN = /^[ \t*]*SEEN:[ \t*]*(yes|no)\b[ \t*]*[,.:;–—-]*[ \t]*(.*)$/im;
/** The most of the review's own reason the thread's last line keeps. */
const MOST_REASON = 240;

/** Why the review didn't see the change, from its "SEEN: no, …" line, or undefined when it didn't say so. */
export function unseenIn(review: string): string | undefined {
  const found = review.match(SEEN);
  if (!found || found[1].toLowerCase() !== "no") return undefined;
  return sentence(found[2]) || "The pages it was shown don't show the change.";
}

/** The review without its SEEN line. */
export const withoutSeen = (review: string) => review.replace(new RegExp(`${SEEN.source}\\r?\\n?`, "gim"), "");

/** The page looked the same on both sides, whatever the review made of it. */
export const LOOKED_THE_SAME = "The pages it opened look exactly the same as before the change.";

/**
 * The review held to what it saw. One that didn't see the change can't score its look: the score goes, and a
 * "SEEN: no" line says why, for the conversation and the thread's last line to pass on.
 */
export function holdToSeen(review: string, unseen: string | undefined): string {
  if (!unseen) return holdToLook(review);
  const rest = review.replace(/^[ \t*]*(LOOK|SEEN):.*(?:\r?\n|$)/gim, "");
  const line = `SEEN: no, ${unseen}`;
  return /^\s*VERDICT:.*$/im.test(rest)
    ? rest.replace(/^(\s*VERDICT:.*)$/im, (verdict) => `${verdict}\n${line}`)
    : `${line}\n${rest}`;
}

/** Words as one tidy sentence or more: a capital first, a full stop last, and not too long. */
export function sentence(said: string): string {
  let text = said.replace(/\s+/g, " ").replace(/\*+$/, "").trim();
  if (!text) return "";
  if (text.length > MOST_REASON) text = `${text.slice(0, MOST_REASON).replace(/\s+\S*$/, "")}…`;
  text = text[0].toUpperCase() + text.slice(1);
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}
