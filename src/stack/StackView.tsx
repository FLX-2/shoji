import { useMemo, useState } from "react";
import { stop } from "../shell/focus";
import { EFFORTS, isFound, labelOf, type ModelId, MODELS } from "../../runtime/src/models";
import { ROLES, STACKS, type Role, type Seat, type Stack, type StackName } from "../../runtime/src/stack";
import type { Bridge, LedgerThread, TrialRequest } from "../bridge";
import {
  changedRoles,
  describeStack,
  EFFORT_NAMES,
  presetOf,
  PRESETS,
  ROLE_NAMES,
  sameStack,
  seatLabel,
  type StackLock,
} from "./lock";
import { listedDay } from "./catalog";
import { familyOf, ModelPick, modelGroups, priceLine } from "./ModelPick";
import type { StackPick } from "./pick";
import type { ProviderPreset } from "./presets";
import { useReaches } from "./reach";
import { SeatMark } from "./SeatMark";
import { TrialSection } from "./TrialSection";
import { formatCost } from "../thread/fold";
import { listed, outcomeFor, testIsFree, testProgress, type StackTesting } from "./useStackTest";
import type { Trial } from "./useTrial";
import { watch } from "./watch";
import { locale } from "../shell/locale";

interface StackViewProps {
  bridge: Bridge;
  /** The open project, whose accepted work a trial replays. */
  repo: string | null;
  trial: Trial | null;
  onStartTrial: (request: TrialRequest) => void;
  onStopTrial: () => void;
  /** The person's own stack, the last they saved. */
  stack: Stack;
  /** The versions they saved, oldest first. */
  lock: StackLock;
  /** What new threads run on instead, when something else is picked on Home. */
  pick?: StackPick | null;
  /** Why stack.lock couldn't be read, if it couldn't. */
  error: string | null;
  onSave: (stack: Stack) => Promise<void>;
  /** The person's past threads, for the Watching row. */
  ledger: LedgerThread[];
  /** Every model the person has had the chance to try: the ones there at first, and new ones once tried or set
   *  aside. Any other model the list brings is Worth a trial. */
  seenModels: ModelId[];
  onSeeModels: (models: ModelId[]) => void;
  /** One-tap stacks on the other providers the person has connected. */
  presets?: ProviderPreset[];
  /** The last test of a stack, and how to start one. */
  testing: StackTesting;
  /** Picks not saved yet, kept by the caller so they're still there when the person comes back. */
  draft?: Stack | null;
  onDraft?: (draft: Stack | null) => void;
}

function when(at: number): string {
  return new Date(at).toLocaleString(locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** What the next thread runs on, beside the stack being looked at. */
function startsOn(draft: boolean, pick: StackPick | null): string {
  const now = pick && (pick.edited ? "Threads start on the stack you changed on Home" : `Threads start on ${pick.name}, picked on Home`);
  if (draft) return `Not saved yet. ${now ?? "Threads still start on the saved stack"}`;
  return now ?? "Applies from the next thread on";
}

/** Which model and effort takes each step, saved to stack.lock with its history. */
export function StackView({
  bridge,
  repo,
  trial,
  onStartTrial,
  onStopTrial,
  stack,
  lock,
  pick = null,
  error,
  onSave,
  ledger,
  seenModels,
  onSeeModels,
  presets = [],
  testing,
  draft: given,
  onDraft,
}: StackViewProps) {
  const [own, setOwn] = useState<Stack | null>(null);
  const draft = onDraft ? (given ?? null) : own;
  const setDraft = onDraft ?? setOwn;
  // Which role's model list Watching asked to open, and when.
  const [openPick, setOpenPick] = useState<{ role: Role; at: number } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const shown = draft ?? stack;
  const changed = changedRoles(stack, shown);
  const preset = presetOf(shown);
  // A stack of the person's own is none of the presets, and Tab still stops at the first.
  const other = !preset && !presets.some((p) => sameStack(shown, p.stack));
  const version = lock.versions.length + 1;

  const edit = (next: Stack) => setDraft(sameStack(next, stack) ? null : next);
  const seat = (role: Role, change: Partial<Seat>) => edit({ ...shown, [role]: { ...shown[role], ...change } });
  // New models from the list that nobody has tried or set aside yet.
  // Only the list's news: a model the person pulled themselves is no surprise to them.
  const reaches = useReaches();
  // Only a model the person could run is worth a trial.
  const fresh = Object.keys(MODELS).filter((id) => !seenModels.includes(id) && !isFound(id) && reaches(id));
  const usedIn = (s: Stack) => ROLES.map((role) => s[role].model);
  // Puts a new model on the roles it most likely suits, and brings Trial into view: nothing runs until Run trial.
  const tryModel = (model: ModelId) => {
    const roles = rolesFor(model, shown);
    edit({ ...shown, ...Object.fromEntries(roles.map((role) => [role, { ...shown[role], model }])) });
    document.getElementById("trial-h")?.scrollIntoView?.({ block: "start" });
  };
  const test = testing.test;
  const progress = test && testProgress(test);
  const outcomes = ROLES.map((role) => ({ role, outcome: outcomeFor(test, role, shown[role]) }));
  const stopped = outcomes.filter((o) => o.outcome?.status === "failed").map((o) => ROLE_NAMES[o.role].label);
  // What the last test came to, once it has ended and while the stack is still the one it tested.
  const tested =
    !test || !progress || progress.running
      ? null
      : progress.stopped
        ? `The test couldn't run: ${progress.stopped}`
        : stopped.length
          ? `${listed(stopped)} can't run as ${stopped.length > 1 ? "they are" : "it is"}. Pick another model, then test again.`
          : outcomes.every((o) => o.outcome?.status === "answered")
            ? `Every model answered.${progress.spent > 0 ? ` The test cost ${formatCost(progress.spent)}.` : ""}`
            : null;
  const save = () =>
    onSave(shown).then(
      () => {
        onSeeModels(usedIn(shown));
        setDraft(null);
        setSaveError(null);
      },
      (e) => setSaveError(String(e)),
    );

  return (
    <>
      <div className={lock.versions.length ? "mh page capped beside" : "mh page capped"}>
        <h1>Stack</h1>
        <span className="r">
          <span className="note">{startsOn(!!draft, pick)}</span>
          <button
            type="button"
            className="btn sm"
            disabled={!!progress?.running}
            title={`Each model answers one short message, so one that can't run says so now.${testIsFree(shown) ? "" : " It costs under a cent."}`}
            onClick={() => void testing.start(shown, repo)}
          >
            {progress?.running ? "Testing" : "Test the stack"}
          </button>
        </span>
      </div>

      <div className={lock.versions.length ? "stack" : "stack fresh"}>
        <div className="smain">
          <section className="crew" aria-labelledby="crew-h">
            <div className="crewh">
              <div>
                <h2 id="crew-h">Which model takes each step</h2>
                <p>Beside each model is its effort: how much it thinks before it answers. More effort costs more.</p>
              </div>
              <div className="seg" role="radiogroup" aria-label="Preset">
                {(Object.keys(STACKS) as StackName[]).map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    role="radio"
                    aria-checked={preset === name}
                    tabIndex={stop(preset === name || (other && i === 0))}
                    data-land={preset === name || undefined}
                    onClick={() => edit(STACKS[name])}
                  >
                    {PRESETS[name]}
                  </button>
                ))}
                {presets.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    role="radio"
                    aria-checked={!preset && sameStack(shown, p.stack)}
                    tabIndex={stop(!preset && sameStack(shown, p.stack))}
                    onClick={() => edit(p.stack)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            {fresh
              .filter((model) => !usedIn(shown).includes(model))
              .map((model) => (
                <div key={model} className="worth">
                  <span className="tag">Worth a trial</span>
                  <p>
                    <b>{labelOf(model)}</b> is new in the model list, at {priceLine(model)} per million tokens.
                  </p>
                  <span className="acts">
                    <button type="button" className="btn sm ghost" onClick={() => onSeeModels([model])}>
                      Not now
                    </button>
                    <button type="button" className="btn sm" onClick={() => tryModel(model)}>
                      Try it on {listed(rolesFor(model, shown).map((role) => ROLE_NAMES[role].label))}
                    </button>
                  </span>
                </div>
              ))}

            <div className="card">
              {outcomes.map(({ role, outcome }) => (
                <div key={role} className="srow role" data-changed={changed.includes(role) || undefined}>
                  <div>
                    <b>
                      {ROLE_NAMES[role].label}
                      <SeatMark outcome={outcome} />
                    </b>
                    <span className="d">
                      {/* The advice names Stack for a thread to send people here; here it's this screen. */}
                      {outcome?.status === "failed" ? outcome.problem.replace(/ in Stack\./, ".") : ROLE_NAMES[role].does}
                    </span>
                  </div>
                  <ModelPick
                    label={`${ROLE_NAMES[role].label} model`}
                    value={shown[role].model}
                    onPick={(model) => seat(role, { model })}
                    fresh={fresh}
                    openAt={openPick?.role === role ? openPick.at : 0}
                  />
                  <div className="seg" role="radiogroup" aria-label={`${ROLE_NAMES[role].label} effort`}>
                    {EFFORTS.map((effort) => (
                      <button
                        key={effort}
                        type="button"
                        role="radio"
                        aria-checked={shown[role].effort === effort}
                        tabIndex={stop(shown[role].effort === effort)}
                        onClick={() => seat(role, { effort })}
                      >
                        {EFFORT_NAMES[effort]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {tested && (
              <p className="tested" role="status">
                {tested}
              </p>
            )}

            {(draft || saveError || error) && (
              <div className="savebar" role="status">
                <p>
                  {saveError
                    ? `Couldn't save stack.lock: ${saveError}`
                    : draft
                      ? changed
                          .map((role) => `${ROLE_NAMES[role].label} becomes ${seatLabel(shown[role])}`)
                          .join(". ") + "."
                      : `stack.lock couldn't be read: ${error} Saving starts a new one.`}
                </p>
                {draft && (
                  <span className="acts">
                    <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
                      Discard
                    </button>
                    <button type="button" className="btn solid" onClick={save}>
                      Save as version {version}
                    </button>
                  </span>
                )}
              </div>
            )}
          </section>

          <TrialSection
            bridge={bridge}
            repo={repo}
            saved={stack}
            candidate={shown}
            trial={trial}
            onStart={(request) => {
              // A model that has been on trial isn't new any more.
              onSeeModels(usedIn(request.stack));
              onStartTrial(request);
            }}
            onStop={onStopTrial}
          />

          <Watching ledger={ledger} stack={stack} onTryAnother={(role) => setOpenPick({ role, at: Date.now() })} />

          <section className="prices" aria-labelledby="prices-h">
            <h2 id="prices-h">Prices</h2>
            <div className="ptable" role="table" aria-label="Prices per million tokens">
              <div className="prow head" role="row">
                <span role="columnheader">Model</span>
                <span role="columnheader" className="n">
                  Input
                </span>
                <span role="columnheader" className="n">
                  Output
                </span>
                <span role="columnheader" className="n">
                  Read from cache
                </span>
              </div>
              {modelGroups(Object.keys(MODELS).filter(reaches))
                .flatMap((g) => g.ids)
                // Models on this computer or on the person's ChatGPT plan bill nothing, so they have no prices to list.
                .filter((model) => !MODELS[model].billing)
                .map((model) => (
                  <div key={model} className="prow" role="row">
                    <span role="cell">{labelOf(model)}</span>
                    <span role="cell" className="n">
                      ${MODELS[model].input.toFixed(2)}
                    </span>
                    <span role="cell" className="n">
                      ${MODELS[model].output.toFixed(2)}
                    </span>
                    <span role="cell" className="n">
                      ${MODELS[model].cacheRead.toFixed(2)}
                    </span>
                  </div>
                ))}
            </div>
            <p className="d">Dollars per million tokens, as Anthropic listed them on {listedDay()}.</p>
          </section>
        </div>

        {lock.versions.length > 0 && <History lock={lock} current={stack} onUse={(s) => edit(s)} />}
      </div>
    </>
  );
}

/**
 * The roles a new model most likely suits: those on a model of its family, or else those on the model closest
 * to it in price.
 */
export function rolesFor(model: ModelId, stack: Stack): Role[] {
  const kin = ROLES.filter((role) => familyOf(stack[role].model) === familyOf(model));
  if (kin.length) return kin;
  const gap = (role: Role) => Math.abs(MODELS[stack[role].model].output - MODELS[model].output);
  const nearest = Math.min(...ROLES.map(gap));
  return ROLES.filter((role) => gap(role) === nearest);
}

/** Models in the saved stack that got slower, dearer or worse at their role this week. Each can open its
 *  role's model list, to put another model on trial. */
function Watching({
  ledger,
  stack,
  onTryAnother,
}: {
  ledger: LedgerThread[];
  stack: Stack;
  onTryAnother: (role: Role) => void;
}) {
  const { compared, regressions } = useMemo(() => watch(ledger, stack, Date.now()), [ledger, stack]);
  if (!compared) return null;
  return (
    <section className="watching" aria-labelledby="watch-h">
      <div>
        <h2 id="watch-h">Watching</h2>
        <p className="d">Each model in your stack, this week of your work against the four weeks before.</p>
      </div>
      {regressions.length === 0 ? (
        <p className="d">No model in your stack got slower, dearer or worse this week.</p>
      ) : (
        <div className="card">
          {regressions.map((r) => (
            <div key={r.role} className="srow watch">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4l9 16H3z" />
                <path d="M12 10v4M12 17v.5" />
              </svg>
              <div>
                <b>{r.headline}</b>
                <span className="d">{r.detail}</span>
              </div>
              <button type="button" className="btn sm" onClick={() => onTryAnother(r.role)}>
                Try another model
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function History({ lock, current, onUse }: { lock: StackLock; current: Stack; onUse: (stack: Stack) => void }) {
  const versions = lock.versions.map((v, i) => ({ ...v, n: i + 1, before: lock.versions[i - 1]?.stack }));
  // The effort column starts two spaces past the longest id, so a provider's longer ids keep their gap.
  const idWidth = Math.max(19, ...ROLES.map((role) => current[role].model.length + 2));
  return (
    <aside className="rpane spane" aria-label="History">
      <h2>Saved versions</h2>
      <p className="meta">Your stack, as stack.lock keeps it, and every one before it.</p>
      <pre className="lockfile">
        {ROLES.map((role) => `${role.padEnd(8)}${current[role].model.padEnd(idWidth)}${current[role].effort}`).join(
          "\n",
        )}
      </pre>
      <ol className="versions" reversed>
        {versions.reverse().map((v) => {
          const preset = presetOf(v.stack);
          const roles = v.before ? changedRoles(v.before, v.stack) : [];
          return (
            <li key={v.n} aria-current={v.n === lock.versions.length ? "true" : undefined}>
              <span className="vh">
                <b>Version {v.n}</b>
                <span className="meta">{when(v.at)}</span>
              </span>
              <span className="meta">
                {roles.length
                  ? roles.map((role) => `${ROLE_NAMES[role].label} on ${seatLabel(v.stack[role])}`).join(". ")
                  : preset
                    ? `The ${PRESETS[preset]} stack`
                    : describeStack(v.stack)}
              </span>
              {v.n !== lock.versions.length && !sameStack(v.stack, current) && (
                <button type="button" className="btn sm ghost" onClick={() => onUse(v.stack)}>
                  Use again
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
