import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Working } from "../shell/Mark";
import { doingLabel, foldRun, formatCost, modelName } from "./fold";
import { Markdown } from "./Markdown";
import { isRunning, type Aside } from "./useThread";

/**
 * Ask, in the side panel: questions about the thread's work that Scout answers by reading it, changing nothing.
 * They go while a run works, and stay out of the conversation, so the run never sees them.
 */
export function AsideView({
  asides,
  onAsk,
  showCosts,
  price,
  draft,
}: {
  /** What a question is likely to cost and may at most, said under the box. */
  price?: string;
  asides: Aside[];
  /** Sends a question. Resolves to false when it was held back, which keeps what was written. */
  onAsk: (question: string) => void | boolean | Promise<void | boolean>;
  showCosts: boolean;
  /** Where a question being written waits while Ask is away. */
  draft?: { ask: string };
}) {
  const [text, setWritten] = useState(draft?.ask ?? "");
  const setText = (now: string) => {
    setWritten(now);
    if (draft) draft.ask = now;
  };
  const answering = isRunning(asides.at(-1));
  const log = useRef<HTMLDivElement>(null);
  const said = asides.reduce((n, a) => n + a.events.length, asides.length);
  // Keeps the latest answer in view as it arrives.
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [said]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const question = text.trim();
    if (!question || answering) return;
    setText("");
    if ((await onAsk(question)) === false) setText(question);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className="asides">
      <div className="aslog" ref={log}>
        {asides.length === 0 ? (
          <div className="empty">
            <h2>Ask on the side</h2>
            <p>Scout reads the work and answers here, changing nothing. A run doesn't see what you ask, so you can ask while it works.</p>
          </div>
        ) : (
          asides.map((aside, i) => <AsideTurn key={i} aside={aside} showCosts={showCosts} />)
        )}
      </div>
      <form className="asbox" onSubmit={send}>
        <textarea
          aria-label="Ask on the side"
          placeholder="Ask about the work"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <button type="submit" className="btn" disabled={!text.trim() || answering}>
          Ask
        </button>
        {/* On a line of its own, always there, so the box doesn't move as it's written in. */}
        {showCosts && price && <span className="cost">{price}</span>}
      </form>
    </div>
  );
}

function AsideTurn({ aside, showCosts }: { aside: Aside; showCosts: boolean }) {
  const run = foldRun(aside.events);
  const step = run.steps.at(-1);
  const live = isRunning(aside);
  const answer = run.result?.status === "answered" ? step?.output?.trim() : undefined;
  const why = aside.error ?? (!live && !answer ? (run.result?.reason ?? aside.exit?.error) : undefined);
  return (
    <div className="asturn">
      <div className="umsg">{aside.ask}</div>
      {live ? (
        <p className="asdoing">
          <span className="c" aria-hidden="true">
            <Working />
          </span>
          {step?.doing ? doingLabel(step.doing) : "Reading the work"}
        </p>
      ) : answer ? (
        <Markdown className="text" text={answer} />
      ) : (
        <p className="esc">{why || "No answer came back."}</p>
      )}
      {!live && step && (
        <p className="asm">
          {modelName(step.model)}
          {showCosts && run.cost > 0 && <> · {formatCost(run.cost)}</>}
        </p>
      )}
    </div>
  );
}
