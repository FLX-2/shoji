import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { markOf, ProviderMark } from "../settings/ProviderMark";
import { seatAgentLabel } from "../../runtime/src/agents";
import { labelOf, type ModelId, MODELS, PROVIDER_NAMES, providerOf } from "../../runtime/src/models";
import { useReaches } from "./reach";

/** Past this many models the list gets a box to narrow it by name. */
const FILTER_FROM = 9;

/** The list's own height at its tallest, the box and note around the models, and the least it keeps clear of the
 *  window's edge. */
const LIST = 330;
const AROUND = 76;
const EDGE = 12;

/** Where the list goes from its button, kept inside the window and whatever scrolls around it: up when there's more
 *  room over the button, and only as tall as fits. */
function placeFor(button: HTMLElement): { up: boolean; tall: number } {
  let [from, to] = [0, window.innerHeight];
  for (let el = button.parentElement; el; el = el.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    const box = el.getBoundingClientRect();
    from = Math.max(from, box.top);
    to = Math.min(to, box.bottom);
  }
  const { top, bottom } = button.getBoundingClientRect();
  const under = to - bottom - EDGE - AROUND;
  const over = top - from - EDGE - AROUND;
  const up = under < LIST && over > under;
  return { up, tall: Math.max(96, Math.min(LIST, up ? over : under)) };
}

/** A model's family, such as Opus: the first word of an Anthropic model's name, or else its provider, since
 *  other providers name their models in ways that don't group. */
export const familyOf = (id: ModelId) =>
  providerOf(id) === "anthropic"
    ? labelOf(id).split(" ")[0]
    : providerOf(id) === "local"
      ? "Local server"
      : PROVIDER_NAMES[providerOf(id)];

/**
 * Every model Shoji knows, in families: the family with the dearest model first, and in each family the newest
 * first. A list that grows with each model the catalog adds stays easy to scan.
 */
export function modelGroups(ids: ModelId[] = Object.keys(MODELS)): { family: string; ids: ModelId[] }[] {
  const families = new Map<string, ModelId[]>();
  for (const id of ids) families.set(familyOf(id), [...(families.get(familyOf(id)) ?? []), id]);
  const newest = (a: ModelId, b: ModelId) => labelOf(b).localeCompare(labelOf(a), "en", { numeric: true });
  // Other providers' names don't say which is newer, so their models go dearest first.
  const order = (a: ModelId, b: ModelId) =>
    providerOf(a) === "anthropic" ? newest(a, b) : MODELS[b].output - MODELS[a].output || newest(a, b);
  const dearest = (members: ModelId[]) => Math.max(...members.map((id) => MODELS[id].output));
  return [...families]
    .map(([family, members]) => ({ family, ids: members.sort(order) }))
    .sort((a, b) => dearest(b.ids) - dearest(a.ids) || a.family.localeCompare(b.family));
}

/** A model's prices, as "$4 in, $20 out": dollars per million tokens. */
export const priceLine = (id: ModelId) =>
  MODELS[id].billing === "local"
    ? "Free, on this computer"
    : MODELS[id].billing === "plan"
      ? providerOf(id) === "claude-code"
        ? "Runs in Claude Code, on your Claude plan"
        : providerOf(id) === "codex"
          ? "Runs in Codex, on your ChatGPT plan"
          : "Using your ChatGPT plan"
      : MODELS[id].billing === "free"
        ? "On Gemini's free tier"
        : MODELS[id].input === 0 && MODELS[id].output === 0
        ? "Free on OpenRouter"
        : `${dollars(MODELS[id].input)} in, ${dollars(MODELS[id].output)} out`;

const dollars = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** One role's model: the pick shows on a lifted button, and the list of every model opens under it. */
export function ModelPick({
  label,
  value,
  onPick,
  fresh = [],
  openAt = 0,
  brief = false,
}: {
  /** What the choice is, such as "Plan model". */
  label: string;
  value: ModelId;
  onPick: (model: ModelId) => void;
  /** Models the list brought that the person hasn't tried or set aside, marked New. */
  fresh?: ModelId[];
  /** Opens the list when it changes to a new time, as when Watching suggests another model for this role. */
  openAt?: number;
  /** Where room is short, the agent a model runs in is said by its mark, and in words on hover. */
  brief?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState<ModelId>(value);
  // Whether the arrow keys put it there, so Enter's row is outlined as in a menu, and the pointer's is not.
  const [byKey, setByKey] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [place, setPlace] = useState({ up: false, tall: LIST });
  const id = useId();
  const reaches = useReaches();

  const all = Object.keys(MODELS).filter((m) => reaches(m) || m === value);
  const filtering = all.length >= FILTER_FROM;
  const mark = markOf(value);
  const wanted = filter.trim().toLowerCase();
  const groups = modelGroups(all.filter((m) => !wanted || labelOf(m).toLowerCase().includes(wanted)));
  const shown = groups.flatMap((g) => g.ids);
  // Family names only help once a family has more than one model.
  const headed = groups.some((g) => g.ids.length > 1);
  const current = shown.includes(active) ? active : shown[0];

  // Placed before it draws, since reaching the picked model in a list that ran off the edge would scroll the page.
  const show = () => {
    setActive(value);
    setByKey(false);
    if (button.current) setPlace(placeFor(button.current));
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    setFilter("");
    if (refocus) button.current?.focus();
  };
  const pick = (model: ModelId) => {
    onPick(model);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    (field.current ?? list.current)?.focus();
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (!openAt) return;
    button.current?.scrollIntoView?.({ block: "center" });
    show();
    // Only a new request opens it, never a new pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAt]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-model="${current}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, current]);

  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move && shown.length) {
      e.preventDefault();
      setByKey(true);
      setActive(shown[(shown.indexOf(current) + move + shown.length) % shown.length]);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setByKey(true);
      setActive(e.key === "Home" ? shown[0] : shown[shown.length - 1]);
    } else if ((e.key === "Enter" || (e.key === " " && !filtering)) && current) {
      e.preventDefault();
      pick(current);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  const option = (model: ModelId) => (
    <li
      key={model}
      id={`${id}-${model}`}
      data-model={model}
      role="option"
      aria-selected={model === value}
      data-active={model === current || undefined}
      data-keyed={(byKey && model === current) || undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => pick(model)}
      onMouseMove={() => {
        if (model === current) return;
        setByKey(false);
        setActive(model);
      }}
    >
      <b>
        {labelOf(model)}
        {fresh.includes(model) && <i className="new">New</i>}
      </b>
      <span>{priceLine(model)}</span>
    </li>
  );

  return (
    <div className="modelpick" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="mbtn"
        aria-label={label}
        title={brief && seatAgentLabel(value) ? `${labelOf(value)} ${seatAgentLabel(value)}` : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => {
          if (open) close(false);
          else show();
        }}
      >
        <span className="tile">
          {mark && <ProviderMark of={mark} small />}
          <span>
            {MODELS[value] ? labelOf(value) : value}
            {!brief && seatAgentLabel(value) && (
              <>
                {" "}
                <span className="agent">{seatAgentLabel(value)}</span>
              </>
            )}
          </span>
        </span>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" />
        </svg>
      </button>
      {open && (
        <div className="mlist" data-up={place.up || undefined}>
          {filtering && (
            <input
              ref={field}
              type="text"
              aria-label={`Find a model for ${label.toLowerCase().replace(/ model$/, "")}`}
              placeholder="Find a model"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={onKey}
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={current ? `${id}-${current}` : undefined}
            />
          )}
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            style={{ maxHeight: place.tall }}
            aria-label={label}
            tabIndex={filtering ? -1 : 0}
            aria-activedescendant={!filtering && current ? `${id}-${current}` : undefined}
            onKeyDown={filtering ? undefined : onKey}
          >
            {headed
              ? groups.map((g) => (
                  <li key={g.family} role="presentation">
                    <span className="k" id={`${id}-${g.family}`}>
                      {markOf(g.ids[0]!) && <ProviderMark of={markOf(g.ids[0]!)!} small />}
                      {g.family}
                    </span>
                    <ul role="group" aria-labelledby={`${id}-${g.family}`}>
                      {g.ids.map(option)}
                    </ul>
                  </li>
                ))
              : shown.map(option)}
            {shown.length === 0 && (
              <li role="presentation" className="none">
                No model is called that.
              </li>
            )}
          </ul>
          <p className="mnote">Dollars per million tokens</p>
        </div>
      )}
    </div>
  );
}
