import { describe, expect, it } from "vitest";
import { readsAsQuestion } from "./asks";

describe("a message that reads as a question", () => {
  it("is answered rather than planned again", () => {
    for (const text of [
      "what model is being used right now",
      "Why did it change the header?",
      "is the test passing",
      "Does this touch the API?",
      // As people type: a word before it, a typo, no capitals.
      "perftect. what can i run on my compuetr to test this?",
      "Perfect, how do I test it",
      "ok so how do i run this",
      "Looks good! Where is the toggle?",
      "whats the command to start it",
      "how to test this",
      "I'm on Windows. How do I try it?",
      "It works. Which files did you change?",
      "can you tell me how to test this?",
      "Could you explain why it needs a store?",
      "Can I run it without building?",
      "should I commit this first",
      "do you know if this works on mac",
      "I'm wondering whether this handles dark mode",
      "What does this do?\nAnd where is it saved?",
    ])
      expect(readsAsQuestion(text), text).toBe(true);
  });

  it("leaves requests as requests, question mark or not", () => {
    for (const text of [
      "Make the button blue",
      "can you make it blue?",
      "Could you add a test?",
      "please rename it",
      "How about a smaller font?",
      "Use Postgres instead.\nAnd add a test.",
      "Why is the header red? It should be blue.",
      "Why is it red? Make it blue.",
      "Perfect. Now add a test.",
      "do it again with a smaller font",
      "When the user is signed out, show a banner",
      "Where the sidebar meets the page, add a line",
      "What I want is a quieter header",
      "how does the toggle save, and add a test for it",
      "The footer is broken. Can you see why?",
      "Explain the setup in the README",
      "Add a toggle?",
      "Evil mode toggle in settings",
      "",
    ])
      expect(readsAsQuestion(text), text).toBe(false);
  });
});
