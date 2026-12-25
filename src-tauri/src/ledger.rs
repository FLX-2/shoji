//! The ledger: every thread, run and model call, kept in a SQLite file on this machine.
//! Receipts read from it. Nothing in it leaves the machine.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::Value;

/// Each entry moves the schema up one version, in order. Never edit one that has shipped.
const MIGRATIONS: &[&str] = &["
    CREATE TABLE threads (
        id INTEGER PRIMARY KEY,
        task TEXT NOT NULL,
        repo TEXT NOT NULL,
        branch TEXT NOT NULL,
        stack TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        committed TEXT,
        committed_at INTEGER
    );
    CREATE TABLE runs (
        id INTEGER PRIMARY KEY,
        thread_id INTEGER NOT NULL REFERENCES threads(id),
        kind TEXT NOT NULL,
        log TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        status TEXT
    );
    CREATE TABLE calls (
        id INTEGER PRIMARY KEY,
        run_id INTEGER NOT NULL REFERENCES runs(id),
        at INTEGER NOT NULL,
        role TEXT NOT NULL,
        step TEXT NOT NULL,
        model TEXT NOT NULL,
        effort TEXT NOT NULL,
        input_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cache_write_tokens INTEGER NOT NULL,
        cache_read_tokens INTEGER NOT NULL,
        cost REAL NOT NULL,
        seconds REAL NOT NULL
    );
    CREATE INDEX runs_by_thread ON runs(thread_id);
    CREATE INDEX calls_by_run ON calls(run_id);
", "
    ALTER TABLE runs ADD COLUMN ask TEXT;
", "
    ALTER TABLE threads ADD COLUMN workdir TEXT;
", "
    ALTER TABLE threads ADD COLUMN title TEXT;
    ALTER TABLE threads ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE threads ADD COLUMN archived_at INTEGER;
    ALTER TABLE threads ADD COLUMN discarded_at INTEGER;
", "
    ALTER TABLE runs ADD COLUMN cap REAL;
", "
    ALTER TABLE runs ADD COLUMN checkpoint TEXT;
    ALTER TABLE runs ADD COLUMN rewound_at INTEGER;
"];

pub struct Ledger(Mutex<Connection>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadRecord {
    pub id: i64,
    pub task: String,
    pub repo: String,
    pub branch: String,
    /// The thread's own copy of the project, where its work happens. Missing for threads from
    /// before each had one, which worked in the project itself.
    pub workdir: Option<String>,
    pub stack: String,
    /// Milliseconds since 1970, as are the other times here.
    pub started_at: i64,
    pub committed: Option<String>,
    pub committed_at: Option<i64>,
    /// A short name: the person's own, or the one Scout gave the task. None until either exists.
    pub title: Option<String>,
    pub pinned: bool,
    /// When the person put the thread away. Its runs and costs stay, for Receipts.
    pub archived_at: Option<i64>,
    /// When the person threw the thread's work away: its copy and its branch are gone.
    pub discarded_at: Option<i64>,
    pub runs: Vec<RunRecord>,
}

/// Where a thread's work is, for putting it away or throwing it out.
pub struct Place {
    pub repo: String,
    pub branch: String,
    pub workdir: Option<String>,
    pub committed: Option<String>,
}

/// The title Scout gave a task on its brief's TITLE: line, if it gave one.
pub fn title_in(brief: &str) -> Option<String> {
    let line = brief.lines().find_map(|l| l.trim().strip_prefix("TITLE:"))?;
    let title: String = line.trim().trim_matches(|c| c == '"' || c == '\'' || c == '*').trim_end_matches('.').trim().chars().take(80).collect();
    (!title.is_empty()).then_some(title)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRecord {
    pub id: i64,
    /// "task", "changes", "build", "replan", "trial", "notes" or "test".
    pub kind: String,
    pub started_at: i64,
    /// ready, needs-work, stopped, failed or planned; none while the run is going.
    pub status: Option<String>,
    /// What the person asked for in this run, as the thread shows it; none for runs from before it was kept.
    pub ask: Option<String>,
    /// Dollars the run was allowed: what was left of its thread's limit when it started. None for runs from
    /// before it was kept, and for trials and project notes.
    pub cap: Option<f64>,
    /// When the person rewound the thread to this run or an earlier one. Its work is gone from the thread's copy
    /// and its turn from the conversation; its calls stay, for Receipts and the thread's limit.
    pub rewound_at: Option<i64>,
    pub calls: Vec<CallRecord>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CallRecord {
    pub at: i64,
    pub role: String,
    pub step: String,
    pub model: String,
    pub effort: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_write_tokens: i64,
    pub cache_read_tokens: i64,
    pub cost: f64,
    pub seconds: f64,
}

type Result<T> = rusqlite::Result<T>;

impl Ledger {
    /// Opens the ledger file. No run can be going while the app starts, so a run left
    /// without an ending, by a crash or a forced quit, is marked interrupted, for the person to pick up.
    pub fn open(path: &Path) -> Result<Self> {
        let ledger = Self::with(Connection::open(path)?)?;
        ledger
            .0
            .lock()
            .unwrap()
            .execute("UPDATE runs SET status = 'interrupted' WHERE status IS NULL", [])?;
        Ok(ledger)
    }

    #[cfg(test)]
    pub fn in_memory() -> Result<Self> {
        Self::with(Connection::open_in_memory()?)
    }

    fn with(conn: Connection) -> Result<Self> {
        conn.pragma_update(None, "foreign_keys", true)?;
        let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
        for (i, migration) in MIGRATIONS.iter().enumerate().skip(version as usize) {
            conn.execute_batch(&format!(
                "BEGIN; {migration} PRAGMA user_version = {}; COMMIT;",
                i + 1
            ))?;
        }
        Ok(Self(Mutex::new(conn)))
    }

    pub fn start_thread(
        &self,
        task: &str,
        repo: &str,
        branch: &str,
        stack: &str,
        at: i64,
    ) -> Result<i64> {
        let conn = self.0.lock().unwrap();
        conn.execute(
            "INSERT INTO threads (task, repo, branch, stack, started_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![task, repo, branch, stack, at],
        )?;
        Ok(conn.last_insert_rowid())
    }

    pub fn start_run(&self, thread: i64, kind: &str, log: &str, at: i64) -> Result<i64> {
        let conn = self.0.lock().unwrap();
        conn.execute(
            "INSERT INTO runs (thread_id, kind, log, started_at) VALUES (?1, ?2, ?3, ?4)",
            params![thread, kind, log, at],
        )?;
        Ok(conn.last_insert_rowid())
    }

    /// Keeps where the thread's own copy of the project is.
    pub fn note_workdir(&self, thread: i64, workdir: &str) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE threads SET workdir = ?2 WHERE id = ?1", params![thread, workdir])?;
        Ok(())
    }

    /// Where a thread's work happens: its own copy, or None for an older thread that worked in
    /// the project itself.
    pub fn workdir_of(&self, thread: i64) -> Result<Option<String>> {
        self.0
            .lock()
            .unwrap()
            .query_row("SELECT workdir FROM threads WHERE id = ?1", [thread], |row| row.get(0))
            .optional()
            .map(Option::flatten)
    }

    /// Keeps what the person asked for in a run, so a reopened thread can show it.
    pub fn note_ask(&self, run: i64, ask: &str) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE runs SET ask = ?2 WHERE id = ?1", params![run, ask])?;
        Ok(())
    }

    /// Keeps what a run was allowed to spend, so a reopened thread knows the limit it was given.
    pub fn note_cap(&self, run: i64, cap: f64) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE runs SET cap = ?2 WHERE id = ?1", params![run, cap])?;
        Ok(())
    }

    /// Keeps the commit that holds the thread's copy as it was when the run started.
    pub fn note_checkpoint(&self, run: i64, checkpoint: &str) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE runs SET checkpoint = ?2 WHERE id = ?1", params![run, checkpoint])?;
        Ok(())
    }

    /// A run's thread, its checkpoint, when it started, and when the thread was last committed, for rewinding.
    pub fn checkpoint_of(&self, run: i64) -> Result<Option<(i64, Option<String>, i64, Option<i64>)>> {
        self.0
            .lock()
            .unwrap()
            .query_row(
                "SELECT r.thread_id, r.checkpoint, r.started_at, t.committed_at
                 FROM runs r JOIN threads t ON t.id = r.thread_id WHERE r.id = ?1",
                [run],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .optional()
    }

    /// The checkpoint of the thread's last turn that built, rewound turns aside, when it has one. A turn that only
    /// answered built nothing, whatever it was sent as.
    pub fn last_built_checkpoint(&self, thread: i64) -> Result<Option<String>> {
        self.0
            .lock()
            .unwrap()
            .query_row(
                "SELECT checkpoint FROM runs
                 WHERE thread_id = ?1 AND rewound_at IS NULL AND kind IN ('task', 'changes', 'build', 'rebuild')
                   AND status IS NOT 'answered'
                 ORDER BY id DESC LIMIT 1",
                [thread],
                |row| row.get(0),
            )
            .optional()
            .map(Option::flatten)
    }

    /// Marks a run and every later run of its thread as rewound.
    pub fn rewind(&self, thread: i64, from_run: i64, at: i64) -> Result<()> {
        self.0.lock().unwrap().execute(
            "UPDATE runs SET rewound_at = ?3 WHERE thread_id = ?1 AND id >= ?2 AND rewound_at IS NULL",
            params![thread, from_run, at],
        )?;
        Ok(())
    }

    /// Where a run's events were written, for reading a thread back.
    pub fn log_of(&self, run: i64) -> Result<Option<String>> {
        self.0
            .lock()
            .unwrap()
            .query_row("SELECT log FROM runs WHERE id = ?1", [run], |row| row.get(0))
            .optional()
    }

    /// Keeps what receipts need from one runtime event: each call, and how the run ended.
    pub fn record(&self, run: i64, event: &Value, at: i64) -> Result<()> {
        match event["type"].as_str() {
            Some("call") => {
                let call = &event["call"];
                let text = |key: &str| call[key].as_str().unwrap_or_default().to_string();
                let count = |key: &str| call[key].as_i64().unwrap_or(0);
                let number = |key: &str| call[key].as_f64().unwrap_or(0.0);
                self.0.lock().unwrap().execute(
                    "INSERT INTO calls (run_id, at, role, step, model, effort, input_tokens, output_tokens,
                        cache_write_tokens, cache_read_tokens, cost, seconds)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![
                        run,
                        at,
                        text("role"),
                        text("step"),
                        text("model"),
                        text("effort"),
                        count("inputTokens"),
                        count("outputTokens"),
                        count("cacheWriteTokens"),
                        count("cacheReadTokens"),
                        number("cost"),
                        number("seconds"),
                    ],
                )?;
            }
            // A trial wraps each replayed task's events and ends with a briefing, which alone
            // says how the trial went.
            Some("runtime") if event["event"]["type"] == "call" => {
                return self.record(run, &event["event"], at);
            }
            Some("briefing") => {
                let outcomes = event["briefing"]["outcomes"].as_array();
                let finished = outcomes.is_some_and(|all| {
                    all.iter()
                        .any(|o| matches!(o["status"].as_str(), Some("ready" | "needs-work")))
                });
                self.0.lock().unwrap().execute(
                    "UPDATE runs SET status = ?2 WHERE id = ?1",
                    params![run, if finished { "ready" } else { "failed" }],
                )?;
            }
            // Scout names the task on its brief's first line, which titles the thread until the person renames it.
            Some("step") if event["role"] == "scout" && event["status"] == "done" => {
                if let Some(title) = event["output"].as_str().and_then(title_in) {
                    self.0.lock().unwrap().execute(
                        "UPDATE threads SET title = ?2
                         WHERE id = (SELECT thread_id FROM runs WHERE id = ?1) AND title IS NULL",
                        params![run, title],
                    )?;
                }
            }
            // A thread ends with its result; project notes and a stack test end with theirs, in the same shape.
            Some("result" | "notes" | "tested") => {
                if let Some(status) = event["result"]["status"].as_str() {
                    self.0.lock().unwrap().execute(
                        "UPDATE runs SET status = ?2 WHERE id = ?1",
                        params![run, status],
                    )?;
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Marks a run that ended without its result, unless it already has one.
    pub fn end_run(&self, run: i64, status: &str) -> Result<()> {
        self.0.lock().unwrap().execute(
            "UPDATE runs SET status = ?2 WHERE id = ?1 AND status IS NULL",
            params![run, status],
        )?;
        Ok(())
    }

    pub fn commit(&self, thread: i64, sha: &str, at: i64) -> Result<()> {
        self.0.lock().unwrap().execute(
            "UPDATE threads SET committed = ?2, committed_at = ?3 WHERE id = ?1",
            params![thread, sha, at],
        )?;
        Ok(())
    }

    /// Names the thread's last commit after one was undone: the one before it, or none.
    pub fn set_commit(&self, thread: i64, last: Option<(&str, i64)>) -> Result<()> {
        self.0.lock().unwrap().execute(
            "UPDATE threads SET committed = ?2, committed_at = ?3 WHERE id = ?1",
            params![thread, last.map(|l| l.0), last.map(|l| l.1)],
        )?;
        Ok(())
    }

    /// Every thread with its runs and their calls, newest thread first.
    pub fn threads(&self) -> Result<Vec<ThreadRecord>> {
        let conn = self.0.lock().unwrap();
        let mut threads = conn
            .prepare(
                "SELECT id, task, repo, branch, stack, started_at, committed, committed_at, workdir,
                    title, pinned, archived_at, discarded_at
                 FROM threads ORDER BY started_at DESC, id DESC",
            )?
            .query_map([], |row| {
                Ok(ThreadRecord {
                    id: row.get(0)?,
                    task: row.get(1)?,
                    repo: row.get(2)?,
                    branch: row.get(3)?,
                    stack: row.get(4)?,
                    started_at: row.get(5)?,
                    committed: row.get(6)?,
                    committed_at: row.get(7)?,
                    workdir: row.get(8)?,
                    title: row.get(9)?,
                    pinned: row.get::<_, i64>(10)? != 0,
                    archived_at: row.get(11)?,
                    discarded_at: row.get(12)?,
                    runs: Vec::new(),
                })
            })?
            .collect::<Result<Vec<_>>>()?;
        let mut runs = conn.prepare(
            "SELECT id, kind, started_at, status, ask, cap, rewound_at FROM runs WHERE thread_id = ?1 ORDER BY started_at, id",
        )?;
        let mut calls = conn.prepare(
            "SELECT at, role, step, model, effort, input_tokens, output_tokens, cache_write_tokens,
                cache_read_tokens, cost, seconds
             FROM calls WHERE run_id = ?1 ORDER BY at, id",
        )?;
        for thread in &mut threads {
            thread.runs = runs
                .query_map([thread.id], |row| {
                    Ok(RunRecord {
                        id: row.get(0)?,
                        kind: row.get(1)?,
                        started_at: row.get(2)?,
                        status: row.get(3)?,
                        ask: row.get(4)?,
                        cap: row.get(5)?,
                        rewound_at: row.get(6)?,
                        calls: Vec::new(),
                    })
                })?
                .collect::<Result<Vec<_>>>()?;
            for run in &mut thread.runs {
                run.calls = calls
                    .query_map([run.id], |row| {
                        Ok(CallRecord {
                            at: row.get(0)?,
                            role: row.get(1)?,
                            step: row.get(2)?,
                            model: row.get(3)?,
                            effort: row.get(4)?,
                            input_tokens: row.get(5)?,
                            output_tokens: row.get(6)?,
                            cache_write_tokens: row.get(7)?,
                            cache_read_tokens: row.get(8)?,
                            cost: row.get(9)?,
                            seconds: row.get(10)?,
                        })
                    })?
                    .collect::<Result<Vec<_>>>()?;
            }
        }
        Ok(threads)
    }

    /// Names a thread, or with None lets Scout's title or the task name it again.
    pub fn set_title(&self, thread: i64, title: Option<&str>) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE threads SET title = ?2 WHERE id = ?1", params![thread, title])?;
        Ok(())
    }

    /// Keeps the stack a thread's next runs take, as JSON, when the person moves it to another tier or hands it
    /// to another stack.
    pub fn set_stack(&self, thread: i64, stack: &str) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE threads SET stack = ?2 WHERE id = ?1", params![thread, stack])?;
        Ok(())
    }

    pub fn set_pinned(&self, thread: i64, pinned: bool) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE threads SET pinned = ?2 WHERE id = ?1", params![thread, pinned as i64])?;
        Ok(())
    }

    /// Puts a thread away at `at`, or with None brings it back.
    pub fn set_archived(&self, thread: i64, at: Option<i64>) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .execute("UPDATE threads SET archived_at = ?2 WHERE id = ?1", params![thread, at])?;
        Ok(())
    }

    /// Notes that a thread's work was thrown away, which puts the thread away too.
    pub fn discard(&self, thread: i64, at: i64) -> Result<()> {
        self.0.lock().unwrap().execute(
            "UPDATE threads SET discarded_at = ?2, archived_at = COALESCE(archived_at, ?2), pinned = 0 WHERE id = ?1",
            params![thread, at],
        )?;
        Ok(())
    }

    pub fn place_of(&self, thread: i64) -> Result<Option<Place>> {
        self.0
            .lock()
            .unwrap()
            .query_row(
                "SELECT repo, branch, workdir, committed FROM threads WHERE id = ?1",
                [thread],
                |row| {
                    Ok(Place { repo: row.get(0)?, branch: row.get(1)?, workdir: row.get(2)?, committed: row.get(3)? })
                },
            )
            .optional()
    }

    /// The logs of runs whose steps nothing needs any more, each with its thread: the runs of threads put away
    /// before `before` whose work is committed or thrown away, and trials and project notes started before it.
    /// A thread whose work is still uncommitted keeps its steps, since its plan is what changes carry on from.
    /// A run still going is never among them.
    pub fn old_logs(&self, before: i64) -> Result<Vec<(i64, String)>> {
        let conn = self.0.lock().unwrap();
        let mut found = conn.prepare(
            "SELECT r.thread_id, r.log FROM runs r JOIN threads t ON t.id = r.thread_id
             WHERE r.status IS NOT NULL
               AND ((t.archived_at < ?1 AND (t.committed IS NOT NULL OR t.discarded_at IS NOT NULL))
                    OR (r.kind IN ('trial', 'notes', 'test') AND r.started_at < ?1))
             ORDER BY r.id",
        )?;
        let logs = found.query_map([before], |row| Ok((row.get(0)?, row.get(1)?)))?.collect();
        logs
    }

    /// Threads whose work is committed and that worked in a copy of their own, as (thread, project, copy).
    pub fn committed_copies(&self) -> Result<Vec<(i64, String, String)>> {
        let conn = self.0.lock().unwrap();
        let mut found = conn.prepare(
            "SELECT id, repo, workdir FROM threads WHERE committed IS NOT NULL AND workdir IS NOT NULL ORDER BY id",
        )?;
        let copies = found.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect();
        copies
    }

    /// The thread a run belongs to, for checking a request for changes names a real thread.
    pub fn has_thread(&self, thread: i64) -> Result<bool> {
        self.0
            .lock()
            .unwrap()
            .query_row("SELECT 1 FROM threads WHERE id = ?1", [thread], |_| Ok(()))
            .optional()
            .map(|found| found.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keeps_the_stack_a_thread_was_handed_to() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger.start_thread("Toggle", "/work/app", "shoji/toggle", "balanced", 0).unwrap();
        ledger.set_stack(thread, r#"{"scout":{"model":"ollama/qwen3:4b","effort":"low"}}"#).unwrap();
        let kept = ledger.threads().unwrap().into_iter().find(|t| t.id == thread).unwrap();
        assert!(kept.stack.contains("ollama/qwen3:4b"));
    }

    #[test]
    fn finds_the_last_turn_that_built_leaving_out_questions_and_rewound_turns() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger.start_thread("Toggle", "/work/app", "shoji/toggle", "balanced", 0).unwrap();
        assert_eq!(ledger.last_built_checkpoint(thread).unwrap(), None);
        let run = |kind: &str, checkpoint: &str| {
            let run = ledger.start_run(thread, kind, "x.jsonl", 0).unwrap();
            ledger.note_checkpoint(run, checkpoint).unwrap();
            run
        };
        run("task", "aaa");
        run("changes", "bbb");
        run("question", "ccc");
        let asked = run("changes", "ccd");
        ledger.record(asked, &json!({ "type": "result", "result": { "status": "answered" } }), 1).unwrap();
        assert_eq!(ledger.last_built_checkpoint(thread).unwrap().as_deref(), Some("bbb"));
        let again = run("changes", "ddd");
        assert_eq!(ledger.last_built_checkpoint(thread).unwrap().as_deref(), Some("ddd"));
        ledger.rewind(thread, again, 5).unwrap();
        assert_eq!(ledger.last_built_checkpoint(thread).unwrap().as_deref(), Some("bbb"));
    }

    #[test]
    fn names_the_old_logs_and_the_committed_copies() {
        let ledger = Ledger::in_memory().unwrap();
        let day = 24 * 60 * 60 * 1000;
        let thread = |task: &str| ledger.start_thread(task, "/work/app", "shoji/x", "balanced", 0).unwrap();
        let run = |thread: i64, kind: &str, log: &str, at: i64, status: Option<&str>| {
            let run = ledger.start_run(thread, kind, log, at).unwrap();
            if let Some(status) = status {
                ledger.end_run(run, status).unwrap();
            }
        };
        // Put away long ago, put away lately, and still in the list.
        let (long_away, lately, kept) = (thread("One"), thread("Two"), thread("Three"));
        ledger.set_archived(long_away, Some(10 * day)).unwrap();
        ledger.set_archived(lately, Some(50 * day)).unwrap();
        // Put away long ago with its work thrown away, and with its work still uncommitted in its copy.
        let (thrown, unfinished) = (thread("Four"), thread("Five"));
        ledger.discard(thrown, 12 * day).unwrap();
        ledger.set_archived(unfinished, Some(10 * day)).unwrap();
        run(thrown, "task", "i.jsonl", 0, Some("failed"));
        run(unfinished, "task", "j.jsonl", 0, Some("needs-work"));
        // Committed in the project itself, from before threads had copies.
        ledger.commit(long_away, "def5678", 9 * day).unwrap();
        run(long_away, "task", "a.jsonl", 0, Some("ready"));
        run(long_away, "question", "b.jsonl", day, Some("ready"));
        run(lately, "task", "c.jsonl", 0, Some("ready"));
        run(kept, "task", "d.jsonl", 0, Some("ready"));
        // An old trial and old notes, a new trial, and an old trial that is somehow still going.
        let (trial, notes, new_trial, going) = (thread("Trial"), thread("Project notes"), thread("Trial"), thread("Trial"));
        run(trial, "trial", "e.jsonl", 5 * day, Some("ready"));
        run(notes, "notes", "f.jsonl", 5 * day, Some("failed"));
        run(new_trial, "trial", "g.jsonl", 45 * day, Some("ready"));
        run(going, "trial", "h.jsonl", 5 * day, None);

        let old = ledger.old_logs(40 * day).unwrap();
        assert_eq!(
            old,
            [
                (thrown, "i.jsonl".to_string()),
                (long_away, "a.jsonl".into()),
                (long_away, "b.jsonl".into()),
                (trial, "e.jsonl".into()),
                (notes, "f.jsonl".into()),
            ]
        );

        ledger.note_workdir(kept, "/data/worktrees/app/three").unwrap();
        ledger.note_workdir(lately, "/data/worktrees/app/two").unwrap();
        ledger.commit(lately, "abc1234", 50 * day).unwrap();
        assert_eq!(ledger.committed_copies().unwrap(), [(lately, "/work/app".to_string(), "/data/worktrees/app/two".to_string())]);
    }

    fn call(role: &str, model: &str, cost: f64) -> Value {
        json!({
            "type": "call",
            "call": {
                "role": role, "step": role, "model": model, "effort": "low",
                "inputTokens": 10, "outputTokens": 20, "cacheWriteTokens": 30, "cacheReadTokens": 40,
                "cost": cost, "seconds": 1.5
            }
        })
    }

    #[test]
    fn keeps_threads_runs_and_calls() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger
            .start_thread(
                "Add a toggle",
                "/work/app",
                "shoji/add-a-toggle",
                "balanced",
                1000,
            )
            .unwrap();
        let run = ledger
            .start_run(thread, "task", "/logs/1.jsonl", 1001)
            .unwrap();
        ledger
            .record(run, &call("plan", "claude-opus-5-5", 0.05), 1002)
            .unwrap();
        ledger
            .record(
                run,
                &json!({ "type": "tool", "tool": "read", "target": "a.ts" }),
                1003,
            )
            .unwrap();
        ledger
            .record(run, &call("build", "claude-sonnet-5-5", 0.02), 1004)
            .unwrap();
        ledger
            .record(
                run,
                &json!({ "type": "result", "result": { "status": "ready" } }),
                1005,
            )
            .unwrap();
        ledger.end_run(run, "failed").unwrap();
        let changes = ledger
            .start_run(thread, "changes", "/logs/2.jsonl", 2000)
            .unwrap();
        ledger.end_run(changes, "stopped").unwrap();
        ledger.note_ask(changes, "Make it blue").unwrap();
        ledger.note_cap(changes, 0.43).unwrap();
        ledger.commit(thread, "abc1234", 3000).unwrap();
        assert_eq!(ledger.workdir_of(thread).unwrap(), None);
        ledger.note_workdir(thread, "/data/worktrees/app/add-a-toggle").unwrap();
        assert_eq!(ledger.workdir_of(thread).unwrap().as_deref(), Some("/data/worktrees/app/add-a-toggle"));
        assert_eq!(ledger.workdir_of(99).unwrap(), None);
        assert_eq!(ledger.log_of(changes).unwrap().as_deref(), Some("/logs/2.jsonl"));
        assert_eq!(ledger.log_of(99).unwrap(), None);

        let threads = ledger.threads().unwrap();
        assert_eq!(threads.len(), 1);
        let t = &threads[0];
        assert_eq!(
            (t.task.as_str(), t.committed.as_deref(), t.committed_at),
            ("Add a toggle", Some("abc1234"), Some(3000))
        );
        assert_eq!(t.workdir.as_deref(), Some("/data/worktrees/app/add-a-toggle"));
        assert_eq!(t.runs.len(), 2);
        assert_eq!(t.runs[0].status.as_deref(), Some("ready"));
        assert_eq!(t.runs[1].status.as_deref(), Some("stopped"));
        assert_eq!((t.runs[0].ask.as_deref(), t.runs[1].ask.as_deref()), (None, Some("Make it blue")));
        assert_eq!((t.runs[0].cap, t.runs[1].cap), (None, Some(0.43)));
        let calls = &t.runs[0].calls;
        assert_eq!(calls.len(), 2);
        assert_eq!(
            (calls[0].role.as_str(), calls[0].model.as_str()),
            ("plan", "claude-opus-5-5")
        );
        assert_eq!((calls[1].cache_read_tokens, calls[1].cost), (40, 0.02));
    }

    #[test]
    fn titles_pins_archives_and_discards_a_thread() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger.start_thread("When a run fails, show why", "/r", "shoji/when-a-run", "{}", 1).unwrap();
        let run = ledger.start_run(thread, "task", "/logs/1.jsonl", 2).unwrap();
        let brief = |output: &str| json!({ "type": "step", "step": "scout", "role": "scout", "status": "done", "output": output });
        ledger.record(run, &brief("TITLE: \"Explain failed runs.\"\nThe runner is in run.ts.\nFILES: run.ts"), 3).unwrap();
        assert_eq!(ledger.threads().unwrap()[0].title.as_deref(), Some("Explain failed runs"));
        // Scout's title never replaces the person's own.
        ledger.set_title(thread, Some("Failed runs")).unwrap();
        ledger.record(run, &brief("TITLE: Something else"), 4).unwrap();
        assert_eq!(ledger.threads().unwrap()[0].title.as_deref(), Some("Failed runs"));
        ledger.set_pinned(thread, true).unwrap();
        ledger.set_archived(thread, Some(5)).unwrap();
        let t = &ledger.threads().unwrap()[0];
        assert!(t.pinned);
        assert_eq!((t.archived_at, t.discarded_at), (Some(5), None));
        ledger.set_archived(thread, None).unwrap();
        ledger.discard(thread, 6).unwrap();
        let t = &ledger.threads().unwrap()[0];
        assert_eq!((t.pinned, t.archived_at, t.discarded_at), (false, Some(6), Some(6)));
        let place = ledger.place_of(thread).unwrap().unwrap();
        assert_eq!((place.repo.as_str(), place.branch.as_str()), ("/r", "shoji/when-a-run"));
        assert!(ledger.place_of(99).unwrap().is_none());
        assert_eq!(title_in("No title here"), None);
    }

    #[test]
    fn keeps_a_trial_s_calls_and_how_it_ended() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger
            .start_thread("Review on Sonnet 5.5", "/r", "", "{}", 1)
            .unwrap();
        let run = ledger.start_run(thread, "trial", "/logs/2.jsonl", 2).unwrap();
        let wrapped = |event: Value| json!({ "type": "runtime", "index": 0, "event": event });
        ledger
            .record(run, &wrapped(call("review", "claude-sonnet-5-5", 0.01)), 3)
            .unwrap();
        ledger
            .record(run, &wrapped(json!({ "type": "result", "result": { "status": "ready" } })), 4)
            .unwrap();
        assert_eq!(ledger.threads().unwrap()[0].runs[0].status, None);
        let briefing = json!({ "type": "briefing", "briefing": { "outcomes": [{ "status": "stopped" }] } });
        ledger.record(run, &briefing, 5).unwrap();

        let runs = &ledger.threads().unwrap()[0].runs;
        assert_eq!(runs[0].kind, "trial");
        assert_eq!(runs[0].calls.len(), 1);
        assert_eq!(runs[0].status.as_deref(), Some("failed"));
    }

    #[test]
    fn keeps_how_project_notes_ended() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger.start_thread("Project notes", "/r", "", "{}", 1).unwrap();
        let run = ledger.start_run(thread, "notes", "/logs/3.jsonl", 2).unwrap();
        ledger
            .record(run, &call("scout", "claude-haiku-5-5", 0.002), 3)
            .unwrap();
        ledger
            .record(run, &json!({ "type": "notes", "result": { "status": "ready" } }), 4)
            .unwrap();

        let runs = &ledger.threads().unwrap()[0].runs;
        assert_eq!((runs[0].kind.as_str(), runs[0].calls.len()), ("notes", 1));
        assert_eq!(runs[0].status.as_deref(), Some("ready"));
    }

    #[test]
    fn keeps_how_a_stack_test_ended_and_what_it_cost() {
        let ledger = Ledger::in_memory().unwrap();
        let thread = ledger.start_thread("Stack test", "", "", "{}", 1).unwrap();
        let run = ledger.start_run(thread, "test", "/logs/4.jsonl", 2).unwrap();
        ledger
            .record(run, &call("scout", "claude-haiku-5-5", 0.0001), 3)
            .unwrap();
        ledger
            .record(run, &json!({ "type": "tested", "result": { "status": "failed", "failed": ["plan"] } }), 4)
            .unwrap();

        let runs = &ledger.threads().unwrap()[0].runs;
        assert_eq!((runs[0].kind.as_str(), runs[0].calls.len()), ("test", 1));
        assert_eq!(runs[0].status.as_deref(), Some("failed"));
    }

    #[test]
    fn lists_the_newest_thread_first() {
        let ledger = Ledger::in_memory().unwrap();
        ledger
            .start_thread("First", "/r", "shoji/first", "balanced", 1)
            .unwrap();
        let second = ledger
            .start_thread("Second", "/r", "shoji/second", "haiku", 2)
            .unwrap();
        let threads = ledger.threads().unwrap();
        assert_eq!(
            threads.iter().map(|t| t.task.as_str()).collect::<Vec<_>>(),
            ["Second", "First"]
        );
        assert!(ledger.has_thread(second).unwrap());
        assert!(!ledger.has_thread(99).unwrap());
    }

    #[test]
    fn reopening_keeps_the_ledger() {
        let dir = std::env::temp_dir().join(format!("shoji-ledger-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("shoji.db");
        let _ = std::fs::remove_file(&path);
        {
            let ledger = Ledger::open(&path).unwrap();
            let thread = ledger
                .start_thread("Kept", "/r", "shoji/kept", "balanced", 1)
                .unwrap();
            ledger.start_run(thread, "task", "/logs/1.jsonl", 2).unwrap();
        }
        let ledger = Ledger::open(&path).unwrap();
        let threads = ledger.threads().unwrap();
        assert_eq!(threads[0].task, "Kept");
        // The app closed while the run was going, so it can't still be running.
        assert_eq!(threads[0].runs[0].status.as_deref(), Some("interrupted"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
