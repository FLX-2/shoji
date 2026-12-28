mod agents;
mod found;
mod chatgpt;
mod checkpoint;
mod scopes;
mod keys;
mod ledger;
mod old;
mod phone;
mod local;
mod ollama;
mod gemini;
mod openrouter;
mod practice;
mod pr;
mod proxy;
mod push;
#[cfg(windows)]
mod redirection;
mod report;
mod updates;
#[cfg(unix)]
mod shell_path;
mod slash;
mod server;
mod terminal;
#[cfg(target_os = "macos")]
mod titlebar;
mod tree;
mod worktree;

use std::fs;
use std::path::{Component, Path};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::async_runtime::Receiver;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

use ledger::{Ledger, ThreadRecord};
use server::Servers;
use terminal::Terminals;

/// A runtime process that's going: its run in the ledger, and the thread it works on.
struct Live {
    child: CommandChild,
    entry: i64,
    thread: i64,
    /// A question asked beside the thread's work, which can go while the work runs and never touches it.
    aside: bool,
}

/// Every runtime process that's going, by run number. Threads work in their own copies of the
/// project, so several run at once, alongside a trial or project notes.
#[derive(Default)]
struct Run {
    live: Mutex<HashMap<u64, Live>>,
    /// Threads a run is being started for: the copy is being made or brought back, and the runtime isn't up yet.
    starting: Mutex<HashSet<i64>>,
    count: AtomicU64,
}

/// Holds a thread as starting, until its run is live or the start has failed.
struct Starting<'a> {
    run: &'a Run,
    thread: Option<i64>,
}

impl Drop for Starting<'_> {
    fn drop(&mut self) {
        if let Some(thread) = self.thread {
            self.run.starting.lock().unwrap().remove(&thread);
        }
    }
}

impl Run {
    /// Takes a thread for a new run, or refuses when it has one going or starting. Starting a run makes or
    /// restores the project's copy and reads the keychain, which can take seconds, so the list of live runs
    /// isn't held meanwhile: Stop, an answer to an ask and the other threads' events all need it.
    ///
    /// An aside only reads, so it goes beside the thread's work: it is refused only when another aside is going.
    fn reserve(&self, thread: Option<i64>, aside: bool) -> Result<Starting<'_>, String> {
        let live = self.live.lock().unwrap();
        if aside {
            if live.values().any(|l| Some(l.thread) == thread && l.aside) {
                return Err("This thread is already answering a question on the side.".into());
            }
            return Ok(Starting { run: self, thread: None });
        }
        let mut starting = self.starting.lock().unwrap();
        if let Some(thread) = thread {
            if live.values().any(|l| l.thread == thread && !l.aside) || !starting.insert(thread) {
                return Err("This thread is already running.".into());
            }
        }
        Ok(Starting { run: self, thread })
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

/// The ledger must never stop a run, so a failed write is only reported.
fn noted<T>(result: rusqlite::Result<T>) -> Option<T> {
    result.map_err(|e| eprintln!("ledger: {e}")).ok()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct KeyStatus {
    saved: bool,
    from_env: bool,
}

/// Whether a provider's key is saved, or found in the shell. Without a provider, Anthropic's.
#[tauri::command]
fn key_status(provider: Option<String>) -> Result<KeyStatus, String> {
    let keyed = keys::keyed(provider.as_deref().unwrap_or("anthropic"))?;
    Ok(KeyStatus {
        saved: keys::saved(keyed).is_some(),
        from_env: keys::from_shell(keyed).is_some(),
    })
}

#[tauri::command]
fn save_key(key: String, provider: Option<String>) -> Result<(), String> {
    keys::save(keys::keyed(provider.as_deref().unwrap_or("anthropic"))?, &key)
}

/// Keeps the key from the shell in the keychain, so Shoji has it however it's opened. The key itself
/// never goes to the window.
#[tauri::command]
fn use_shell_key(provider: Option<String>) -> Result<(), String> {
    let keyed = keys::keyed(provider.as_deref().unwrap_or("anthropic"))?;
    let key = keys::from_shell(keyed).ok_or("No key was found in the shell.")?;
    keys::save(keyed, &key)
}

#[tauri::command]
fn forget_key(provider: Option<String>) -> Result<(), String> {
    keys::forget(keys::keyed(provider.as_deref().unwrap_or("anthropic"))?)
}

/// Git projects the person worked on with Claude Code or Codex, for setup to offer.
#[tauri::command]
async fn found_projects() -> Vec<found::FoundProject> {
    let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) else { return vec![] };
    let codex = std::env::var_os("CODEX_HOME").filter(|d| !d.is_empty()).map(std::path::PathBuf::from);
    tauri::async_runtime::spawn_blocking(move || found::found_in(Path::new(&home), codex))
        .await
        .unwrap_or_default()
}

/// Every key a run of this stack gets, and the ChatGPT sign-in's token when a role is on the plan.
fn run_keys(app: &AppHandle, stack: &serde_json::Value) -> Result<Vec<(String, String)>, String> {
    let mut env = keys::run_env(stack, keys::any)?;
    if chatgpt::uses_plan(stack) {
        env.extend(chatgpt::run_env(&app.state::<chatgpt::Store>().load())?);
    }
    Ok(env)
}

/// Hands a running run a fresh ChatGPT token on its input, or says the person signed out.
fn renew_for(app: AppHandle, id: u64) {
    tauri::async_runtime::spawn(async move {
        let reply = match app.state::<chatgpt::Store>().token().await {
            Ok(Some((token, expires))) => serde_json::json!({ "token": token, "expires": expires }),
            _ => serde_json::json!({ "signedOut": true }),
        };
        if let Some(going) = app.state::<Run>().live.lock().unwrap().get_mut(&id) {
            let _ = going.child.write(format!("{reply}\n").as_bytes());
        }
    });
}

/// Opens a web address in the person's browser.
fn open_in_browser(url: &str) -> Result<(), String> {
    let mut command = if cfg!(target_os = "macos") {
        Command::new("open")
    } else if cfg!(windows) {
        // Unlike start or explorer, this keeps every & in the address.
        let mut c = Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    } else {
        Command::new("xdg-open")
    };
    command.arg(url).spawn().map(|_| ()).map_err(|_| "Shoji couldn't open your browser.".to_string())
}

/// Opens a new bug report on Shoji's GitHub page, with the form's fields filled in for the person to read,
/// change and submit. Shoji itself sends nothing.
#[tauri::command]
fn report_problem(fields: Vec<(String, String)>) -> Result<(), String> {
    open_in_browser(&report::issue_url(&fields))
}

#[tauri::command]
fn chatgpt_status(store: State<chatgpt::Store>) -> chatgpt::Status {
    store.status()
}

/// Signs in with ChatGPT in the browser. Waits until the person allows Shoji, says no, or five minutes pass.
#[tauri::command]
async fn chatgpt_sign_in(store: State<'_, chatgpt::Store>) -> Result<chatgpt::Status, String> {
    store.sign_in(open_in_browser).await
}

/// Signs out of ChatGPT. Returns a note when ChatGPT didn't confirm the sign-out on its side.
#[tauri::command]
async fn chatgpt_sign_out(store: State<'_, chatgpt::Store>) -> Result<Option<String>, String> {
    store.sign_out().await
}

/// Opens ChatGPT's settings, where the person sees and manages their plan's usage.
#[tauri::command]
fn chatgpt_manage_usage() -> Result<(), String> {
    open_in_browser(chatgpt::USAGE_PAGE)
}

/// Connects OpenRouter in the browser and keeps the key it hands back in the keychain.
#[tauri::command]
async fn openrouter_connect() -> Result<(), String> {
    let key = openrouter::connect(open_in_browser).await?;
    keys::save(keys::keyed("openrouter")?, &key)
}

/// The models OpenRouter lists that can use tools, dearest first.
#[tauri::command]
async fn openrouter_models() -> Result<Vec<openrouter::Listed>, String> {
    openrouter::models().await
}

/// The practice project, made the first time it's asked for, and the task Home offers first in it.
#[tauri::command]
fn practice_project(app: AppHandle) -> Result<(String, String), String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let dir = practice::make(&data)?;
    Ok((dir.to_string_lossy().into_owned(), practice::FIRST_TASK.to_string()))
}

/// The Gemini models the person's key can use for a task.
#[tauri::command]
async fn gemini_models() -> Result<Vec<gemini::Listed>, String> {
    let key = keys::any(keys::keyed("gemini")?).ok_or("Add your Gemini API key in Settings first.")?;
    gemini::models(&key).await
}

/// The models the person's ChatGPT plan offers. Empty when signed out.
#[tauri::command]
async fn chatgpt_models(store: State<'_, chatgpt::Store>) -> Result<Vec<chatgpt::PlanModel>, String> {
    store.models().await
}

/// The models pulled into Ollama on this computer that can call tools, largest first.
#[tauri::command]
async fn ollama_models() -> Result<Vec<ollama::Pulled>, String> {
    let host = std::env::var("OLLAMA_HOST").ok();
    tauri::async_runtime::spawn_blocking(move || ollama::pulled(host.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

/// The coding agents installed on this computer, such as Claude Code, that can take a seat on the
/// person's own plan.
#[tauri::command]
async fn agent_clis(app: AppHandle) -> Result<Vec<agents::Found>, String> {
    let path = std::env::var("PATH").ok();
    let home = app.path().home_dir().ok();
    tauri::async_runtime::spawn_blocking(move || agents::found(path.as_deref(), home.as_deref()))
        .await
        .map_err(|e| e.to_string())
}

/// LM Studio or llama.cpp's server on this computer, and the models it has loaded.
#[tauri::command]
async fn local_models() -> Result<local::Found, String> {
    let given = std::env::var("SHOJI_LOCAL_URL").ok();
    tauri::async_runtime::spawn_blocking(move || local::found(given.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn pick_project(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("Open a project")
        .blocking_pick_folder()
        .and_then(|path| path.into_path().ok())
        .map(|path| path.display().to_string())
}

#[tauri::command]
async fn pick_attachments(app: AppHandle) -> Vec<String> {
    app.dialog()
        .file()
        .set_title("Attach screenshots or files")
        .blocking_pick_files()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|path| path.into_path().ok())
        .map(|path| path.display().to_string())
        .collect()
}

/// The most a pasted screenshot may weigh, which is the most a model takes for one image.
const MAX_PASTED_BYTES: usize = 5 * 1024 * 1024;

/// Keeps a pasted screenshot as a file in the app's data, so a run can attach it like any other.
#[tauri::command]
fn save_attachment(app: AppHandle, name: String, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.len() > MAX_PASTED_BYTES {
        return Err("That image is over 5 MB, the most a model takes for one image.".into());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("attachments");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}-{}", now_ms(), attachment_name(&name)));
    fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file.display().to_string())
}

/// A file name with nothing that could reach outside the folder it's written to.
fn attachment_name(name: &str) -> String {
    let kept: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '-' })
        .collect();
    let kept = kept.trim_start_matches('.');
    if kept.is_empty() { "pasted.png".into() } else { kept.into() }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunRequest {
    repo: String,
    task: String,
    /// Each role's model and effort, as the runtime's --stack-json takes it.
    stack: serde_json::Value,
    /// Dollars this run may spend.
    cap: f64,
    /// Set when the run carries on a thread: changes to its work, or building or replanning its plan.
    changes: Option<Changes>,
    /// Stop once the plan is written, for the person to build or change it.
    #[serde(default)]
    plan_only: bool,
    /// A small change: skip Scout and Plan, build the task as written, then check and review it.
    #[serde(default)]
    quick: bool,
    /// A plan with separate pieces can go to several builders at once.
    #[serde(default)]
    parts: bool,
    /// A lead on the Scout seat's model runs the task, calling the seats it needs. Check and Review still run.
    #[serde(default)]
    lead: bool,
    /// A new thread that starts with a question: Scout answers it and nothing changes.
    #[serde(default)]
    answer: bool,
    /// Screenshots and files the person attached to the thread's task.
    #[serde(default)]
    attachments: Vec<String>,
    /// Commands beyond the checks that the person allowed in this project.
    #[serde(default)]
    allowed_commands: Vec<String>,
    /// How much runs without asking: "auto" or "full". None asks about every command beyond the allowed ones.
    permission: Option<String>,
    /// Patterns for files no role may read, change or list. None keeps the runtime's own.
    private_files: Option<Vec<String>>,
    /// The downloaded model list, as the runtime's --models-json takes it. None keeps the built-in one.
    models: Option<serde_json::Value>,
    /// What the person asked for, as the thread shows it, kept so a reopened thread can show it again.
    ask: Option<String>,
    /// The person's MCP servers, as the runtime's --mcp-json takes them.
    mcp_servers: Option<serde_json::Value>,
    /// The project's dev command, which Build may start to look at pages. None or empty: Build doesn't look.
    dev_command: Option<String>,
    /// With a dev command: where the project's dev server already answers, when Preview has it up for this thread.
    dev_url: Option<String>,
    /// Build can ask for the dev server to be started for the person once the run ends, which the app does.
    #[serde(default)]
    can_serve: bool,
    /// With a dev command: Review sees the pages Build looked at, before and after, and scores the look.
    #[serde(default)]
    look_review: bool,
    /// For a new thread that carries on a committed one: the branch its copy starts from. None starts
    /// from the project's last commit.
    from: Option<String>,
}

/// The runtime's --private flags. An empty list is passed as one empty pattern, which keeps
/// nothing private, since no flag at all means the runtime's defaults.
fn private_args(patterns: &Option<Vec<String>>) -> Vec<String> {
    match patterns {
        None => vec![],
        Some(list) if list.is_empty() => vec!["--private=".into()],
        Some(list) => list.iter().map(|pattern| format!("--private={pattern}")).collect(),
    }
}

/// The runtime's --models-json flag, joined with = so the list can't be read as a flag of its own.
fn models_args(models: &Option<serde_json::Value>) -> Vec<String> {
    models.iter().map(|list| format!("--models-json={list}")).collect()
}

/// The runtime's --mcp-json flag, joined with = in the same way.
fn mcp_args(servers: &Option<serde_json::Value>) -> Vec<String> {
    servers.iter().map(|list| format!("--mcp-json={list}")).collect()
}

#[derive(Serialize)]
struct Started {
    run: u64,
    /// The thread's id in the ledger.
    thread: i64,
    /// The thread's branch, where its work is committed.
    branch: String,
    /// The thread's own copy of the project, where its work happens. None for an older thread
    /// that works in the project itself.
    workdir: Option<String>,
    /// The run's id in the ledger, which rewinding names.
    entry: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Changes {
    /// The thread in the ledger these changes belong to.
    thread: i64,
    notes: String,
    plan: String,
    /// The thread's branch, which the project must still be on.
    branch: String,
    /// "changes" to the work (the default), "build" for an approved plan, "rebuild" to build it again
    /// from the start, "review" to check and review the work again, "checks" to only run the checks, "replan" for
    /// notes on the plan,
    /// "question" for a question about the work, which changes nothing, or "aside" for a question asked on the
    /// side, which can go while the work runs and never joins the conversation.
    #[serde(default)]
    kind: Option<String>,
    /// The conversation before this message and how the checks last came out, as the runtime reads it.
    #[serde(default)]
    earlier: Option<serde_json::Value>,
    /// Checks that failed before the thread's first build, which these changes leave alone.
    #[serde(default)]
    failing_before: Vec<String>,
    /// The failures those checks named then, so a new one inside them still counts.
    #[serde(default)]
    failing_tests_before: Vec<String>,
    /// The checks ran before the thread's first build, so `failing_before` is complete even when empty.
    #[serde(default)]
    checked_before: bool,
}

impl Changes {
    fn kind(&self) -> &str {
        match self.kind.as_deref() {
            Some("build") => "build",
            Some("rebuild") => "rebuild",
            Some("review") => "review",
            Some("checks") => "checks",
            Some("replan") => "replan",
            Some("question") => "question",
            Some("aside") => "aside",
            _ => "changes",
        }
    }
}

#[derive(Clone, Serialize)]
struct RunEvent {
    run: u64,
    event: serde_json::Value,
}

#[derive(Clone, Serialize)]
struct Exit {
    run: u64,
    code: Option<i32>,
    /// What the runtime wrote to stderr, such as why it couldn't start.
    error: String,
}

/// Starts the runtime on a task and returns its run number. The run's events arrive as
/// `runtime-event`, then one `runtime-exit`, each carrying that number. A new task gets
/// its own branch, in its own copy of the project; changes carry on in the thread's copy.
///
/// Off the window's own thread: copying a large project, or macOS asking for the keychain, would
/// otherwise hold the whole window still until it was done.
#[tauri::command(async)]
fn start_run(
    app: AppHandle,
    run: State<Run>,
    ledger: State<Ledger>,
    request: RunRequest,
) -> Result<Started, String> {
    let ask = request.ask.clone();
    let cap = request.cap;
    let aside = request.changes.as_ref().is_some_and(|c| c.kind() == "aside");
    let _starting = run.reserve(request.changes.as_ref().map(|c| c.thread), aside)?;
    let keys = run_keys(&app, &request.stack)?;

    // Every event is kept on disk, so receipts have each call's tokens and cost.
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let runs = data.join("runs");
    fs::create_dir_all(&runs).map_err(|e| e.to_string())?;
    let stamp = now_ms();
    let log = runs.join(format!("{stamp}.jsonl"));

    let repo = request.repo;
    if let Some(changes) = &request.changes {
        if !ledger.has_thread(changes.thread).map_err(|e| e.to_string())? {
            return Err("That thread isn't in the ledger.".into());
        }
    }
    // Where the work happens: the thread's own copy, made now for a new task.
    let (branch, workdir, made) = match &request.changes {
        Some(changes) => match ledger.workdir_of(changes.thread).map_err(|e| e.to_string())? {
            Some(dir) => {
                worktree::restore(&repo, Path::new(&dir), &changes.branch)?;
                (on_branch(&dir, &changes.branch)?, Some(dir), false)
            }
            None => (on_branch(&repo, &changes.branch)?, None, false),
        },
        None => {
            let (branch, dir) = worktree::create(&repo, &data.join("worktrees"), &request.task, request.from.as_deref())?;
            (branch, Some(dir.display().to_string()), true)
        }
    };
    let dir = workdir.clone().unwrap_or_else(|| repo.clone());

    let task = request.task.clone();
    let stack = request.stack.to_string();
    let thread = request.changes.as_ref().map(|c| (c.thread, c.kind().to_string()));
    let mut args = vec![
        "--json".to_string(),
        "--repo".into(),
        dir.clone(),
        "--task".into(),
        request.task,
        "--stack-json".into(),
        stack.clone(),
        "--cap".into(),
        format!("{:.4}", request.cap),
        "--log".into(),
        log.display().to_string(),
    ];
    if request.plan_only {
        args.push("--plan-only".into());
    }
    if request.parts {
        args.push("--parts".into());
    }
    if request.quick && request.changes.is_none() {
        args.push("--quick".into());
    }
    if request.lead && request.changes.is_none() {
        args.push("--lead".into());
    }
    // A thread can start with a question, which needs no plan.
    let answering = request.answer && request.changes.is_none();
    if answering {
        args.extend(["--question".into(), task.clone()]);
    }
    args.extend(request.attachments.iter().map(|file| format!("--attach={file}")));
    args.extend(request.allowed_commands.iter().map(|command| format!("--allow={command}")));
    args.extend(
        request.permission.iter().filter(|p| matches!(p.as_str(), "auto" | "full")).map(|p| format!("--permission={p}")),
    );
    args.extend(private_args(&request.private_files));
    args.extend(models_args(&request.models));
    args.extend(mcp_args(&request.mcp_servers));
    // Joined with = so the command can't be read as a flag of its own.
    args.extend(request.dev_command.iter().filter(|c| !c.trim().is_empty()).map(|c| format!("--dev-command={c}")));
    // Where the pages Build looked at are saved before and after the work, beside the run's log.
    if request.dev_command.as_deref().is_some_and(|c| !c.trim().is_empty()) {
        args.push(format!("--shots-dir={}", runs.join(format!("{stamp}-shots")).display()));
        if request.look_review {
            args.push("--look-review".into());
        }
        args.extend(request.dev_url.iter().map(|url| format!("--dev-url={url}")));
    }
    if request.can_serve {
        args.push("--can-serve".into());
    }
    if let Some(changes) = request.changes {
        let plan = runs.join(format!("{stamp}-plan.md"));
        fs::write(&plan, &changes.plan).map_err(|e| e.to_string())?;
        args.extend(["--plan-file".into(), plan.display().to_string()]);
        // In a file, since Windows holds a command line to 32,767 characters.
        if let Some(said) = &changes.earlier {
            let earlier = runs.join(format!("{stamp}-earlier.json"));
            fs::write(&earlier, said.to_string()).map_err(|e| e.to_string())?;
            args.extend(["--earlier-file".into(), earlier.display().to_string()]);
        }
        // Joined with = so a command can't be read as a flag of its own.
        args.extend(changes.failing_before.iter().map(|command| format!("--failing-before={command}")));
        args.extend(changes.failing_tests_before.iter().map(|name| format!("--failing-test-before={name}")));
        if changes.checked_before {
            args.push("--checked-before".into());
        }
        match changes.kind() {
            "build" => args.push("--build".into()),
            "rebuild" => args.extend(["--build".into(), "--fresh".into()]),
            "checks" => args.push("--checks-only".into()),
            "review" if changes.notes.is_empty() => args.push("--review".into()),
            "review" => args.extend(["--review".into(), "--review-notes".into(), changes.notes]),
            // The runtime answers it as any question: the ledger is what keeps it apart.
            "aside" => args.extend(["--question".into(), changes.notes]),
            kind => args.extend([format!("--{kind}"), changes.notes]),
        }
    }

    // The ledger keeps the thread and run first, so every call the run makes has a home.
    let recorded = match thread {
        Some((thread, kind)) => Ok((thread, kind)),
        None => ledger.start_thread(&task, &repo, &branch, &stack, stamp).and_then(|thread| {
            ledger.note_workdir(thread, &dir)?;
            Ok((thread, if answering { "question" } else { "task" }.to_string()))
        }),
    }
    .and_then(|(thread, kind)| {
        let entry = ledger.start_run(thread, &kind, &log.display().to_string(), stamp)?;
        if let Some(ask) = &ask {
            ledger.note_ask(entry, ask)?;
        }
        ledger.note_cap(entry, cap)?;
        // The thread's own copy as it is before this run, so the thread can be rewound to here. A run in the
        // project itself, from before threads had copies, isn't checkpointed: rewinding would touch the person's
        // own files.
        if workdir.is_some() {
            match checkpoint::take(&dir, entry) {
                Ok(sha) => ledger.note_checkpoint(entry, &sha)?,
                Err(e) => eprintln!("no checkpoint for run {entry}: {e}"),
            }
        }
        Ok((thread, entry))
    })
    .map_err(|e| e.to_string());
    let spawned = recorded.and_then(|ids| {
        let command = app.shell().sidecar("shoji-runtime").map_err(|e| e.to_string())?;
        let spawned = command
            .args(args)
            .envs(keys)
            .envs(cargo_builds(&data, &repo))
            // In a group of its own, so stopping the run stops what the runtime started too.
            .set_process_group(true)
            .spawn()
            .map_err(|e| {
                noted(ledger.end_run(ids.1, "failed"));
                e.to_string()
            })?;
        Ok((ids, spawned))
    });
    let ((thread, entry), (events, child)) = match spawned {
        Ok(spawned) => spawned,
        Err(e) => {
            // Leave the project as it was found.
            if made {
                worktree::remove(&repo, &dir);
                let _ = git(&repo, &["branch", "--quiet", "-D", &branch]);
            }
            return Err(e);
        }
    };
    let id = run.count.fetch_add(1, Ordering::Relaxed) + 1;
    run.live.lock().unwrap().insert(id, Live { child, entry, thread, aside });
    watch(app, events, id, entry);
    Ok(Started { run: id, thread, branch, workdir, entry })
}

/// Where a run's cargo keeps what it builds: one folder for all of a project's threads. Each thread works in a copy
/// of its own, so without it every thread, and every look at the project as it was, would build all of its
/// packages from nothing. A project or a person that names a folder keeps it.
fn cargo_builds(data: &Path, repo: &str) -> Option<(&'static str, String)> {
    const NAME: &str = "CARGO_TARGET_DIR";
    let named = |file: &str| {
        fs::read_to_string(Path::new(repo).join(file)).is_ok_and(|config| config.contains("target-dir"))
    };
    if std::env::var_os(NAME).is_some() || named(".cargo/config.toml") || named("src-tauri/.cargo/config.toml") {
        return None;
    }
    let project = Path::new(repo).file_name()?.to_str().map(slug)?;
    Some((NAME, data.join(old::BUILDS).join(project).display().to_string()))
}

/// Passes a run's events to the app and the ledger until the runtime exits.
fn watch(app: AppHandle, mut events: Receiver<CommandEvent>, id: u64, entry: i64) {
    tauri::async_runtime::spawn(async move {
        let mut stderr = Vec::new();
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    if let Ok(event) = serde_json::from_slice::<serde_json::Value>(&line) {
                        // A run on the ChatGPT plan asks for a fresh token when its own nears its end.
                        if event["type"] == "token-request" {
                            renew_for(app.clone(), id);
                            continue;
                        }
                        noted(app.state::<Ledger>().record(entry, &event, now_ms()));
                        let _ = app.emit("runtime-event", RunEvent { run: id, event });
                    }
                }
                CommandEvent::Stderr(line) => {
                    stderr.push(String::from_utf8_lossy(&line).trim_end().to_string())
                }
                CommandEvent::Terminated(status) => {
                    app.state::<Run>().live.lock().unwrap().remove(&id);
                    noted(app.state::<Ledger>().end_run(entry, "failed"));
                    let exit = Exit {
                        run: id,
                        code: status.code,
                        error: stderr.join("\n").trim().to_string(),
                    };
                    let _ = app.emit("runtime-exit", exit);
                }
                _ => {}
            }
        }
    });
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrialRequest {
    repo: String,
    /// What the trial tries, in words, as the ledger and Receipts name it.
    label: String,
    /// The candidate stack, as the runtime's --stack-json takes it.
    stack: serde_json::Value,
    /// Dollars the whole trial may spend.
    cap: f64,
    /// The accepted tasks to replay: {task, commit, was}, as the runtime's --trial-file takes them.
    tasks: Vec<serde_json::Value>,
    /// Patterns for files no role may read, change or list. None keeps the runtime's own.
    private_files: Option<Vec<String>>,
    /// The downloaded model list, as the runtime's --models-json takes it. None keeps the built-in one.
    models: Option<serde_json::Value>,
}

/// Replays accepted tasks on a candidate stack in scratch copies of the project. The project
/// itself is never touched. Its events and exit arrive like a thread's, under its run number.
#[tauri::command(async)]
fn start_trial(
    app: AppHandle,
    run: State<Run>,
    ledger: State<Ledger>,
    request: TrialRequest,
) -> Result<u64, String> {
    let keys = run_keys(&app, &request.stack)?;
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let runs = data.join("runs");
    fs::create_dir_all(&runs).map_err(|e| e.to_string())?;
    let stamp = now_ms();
    let log = runs.join(format!("{stamp}.jsonl"));
    let tasks = runs.join(format!("{stamp}-trial.json"));
    let contents = serde_json::json!({ "tasks": request.tasks }).to_string();
    fs::write(&tasks, contents).map_err(|e| e.to_string())?;

    let stack = request.stack.to_string();
    let thread = ledger
        .start_thread(&request.label, &request.repo, "", &stack, stamp)
        .map_err(|e| e.to_string())?;
    let entry = ledger
        .start_run(thread, "trial", &log.display().to_string(), stamp)
        .map_err(|e| e.to_string())?;
    let private = private_args(&request.private_files);
    let models = models_args(&request.models);
    let mut args = vec![
        "--json".to_string(),
        "--repo".into(),
        request.repo,
        "--trial-file".into(),
        tasks.display().to_string(),
        "--stack-json".into(),
        stack,
        "--cap".into(),
        format!("{:.4}", request.cap),
        "--log".into(),
        log.display().to_string(),
    ];
    args.extend(private);
    args.extend(models);
    let command = app.shell().sidecar("shoji-runtime").map_err(|e| e.to_string())?;
    let (events, child) = command
        .args(args)
        .envs(keys)
        .set_process_group(true)
        .spawn()
        .map_err(|e| {
            noted(ledger.end_run(entry, "failed"));
            e.to_string()
        })?;
    let id = run.count.fetch_add(1, Ordering::Relaxed) + 1;
    run.live.lock().unwrap().insert(id, Live { child, entry, thread, aside: false });
    watch(app, events, id, entry);
    Ok(id)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotesRequest {
    repo: String,
    /// The stack, as the runtime's --stack-json takes it. Its scout reads the project.
    stack: serde_json::Value,
    /// Dollars the notes may cost.
    cap: f64,
    /// Patterns for files the scout may not read or list. None keeps the runtime's own.
    private_files: Option<Vec<String>>,
    /// The downloaded model list, as the runtime's --models-json takes it. None keeps the built-in one.
    models: Option<serde_json::Value>,
}

/// Has the scout read the project and write SHOJI.md, the notes Plan reads before every task.
/// Returns None when the project already has notes, since there's nothing to write. Otherwise
/// its events and exit arrive like a thread's, under the returned run number.
#[tauri::command(async)]
fn start_notes(
    app: AppHandle,
    run: State<Run>,
    ledger: State<Ledger>,
    request: NotesRequest,
) -> Result<Option<u64>, String> {
    if Path::new(&request.repo).join("SHOJI.md").exists() {
        return Ok(None);
    }
    let keys = run_keys(&app, &request.stack)?;
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let runs = data.join("runs");
    fs::create_dir_all(&runs).map_err(|e| e.to_string())?;
    let stamp = now_ms();
    let log = runs.join(format!("{stamp}.jsonl"));

    let stack = request.stack.to_string();
    let thread = ledger
        .start_thread("Project notes", &request.repo, "", &stack, stamp)
        .map_err(|e| e.to_string())?;
    let entry = ledger
        .start_run(thread, "notes", &log.display().to_string(), stamp)
        .map_err(|e| e.to_string())?;
    let private = private_args(&request.private_files);
    let models = models_args(&request.models);
    let mut args = vec![
        "--json".to_string(),
        "--repo".into(),
        request.repo,
        "--notes".into(),
        "--stack-json".into(),
        stack,
        "--cap".into(),
        format!("{:.4}", request.cap),
        "--log".into(),
        log.display().to_string(),
    ];
    args.extend(private);
    args.extend(models);
    let command = app.shell().sidecar("shoji-runtime").map_err(|e| e.to_string())?;
    let (events, child) = command
        .args(args)
        .envs(keys)
        .set_process_group(true)
        .spawn()
        .map_err(|e| {
            noted(ledger.end_run(entry, "failed"));
            e.to_string()
        })?;
    let id = run.count.fetch_add(1, Ordering::Relaxed) + 1;
    run.live.lock().unwrap().insert(id, Live { child, entry, thread, aside: false });
    watch(app, events, id, entry);
    Ok(Some(id))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TestRequest {
    /// The open project, if there is one, which Receipts lists the test under. The test itself touches no project.
    repo: Option<String>,
    /// The stack to test, as the runtime's --stack-json takes it.
    stack: serde_json::Value,
    /// Dollars the whole test may spend.
    cap: f64,
    /// The downloaded model list, as the runtime's --models-json takes it. None keeps the built-in one.
    models: Option<serde_json::Value>,
}

/// Sends each seat's model one short message, so one that can't run says so before a task. Its events and
/// exit arrive like a thread's, under the returned run number, and its cost is kept for Receipts.
#[tauri::command(async)]
fn start_test(
    app: AppHandle,
    run: State<Run>,
    ledger: State<Ledger>,
    request: TestRequest,
) -> Result<u64, String> {
    let keys = run_keys(&app, &request.stack)?;
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let runs = data.join("runs");
    fs::create_dir_all(&runs).map_err(|e| e.to_string())?;
    let stamp = now_ms();
    let log = runs.join(format!("{stamp}.jsonl"));

    let stack = request.stack.to_string();
    let thread = ledger
        .start_thread("Stack test", request.repo.as_deref().unwrap_or(""), "", &stack, stamp)
        .map_err(|e| e.to_string())?;
    let entry = ledger
        .start_run(thread, "test", &log.display().to_string(), stamp)
        .map_err(|e| e.to_string())?;
    let mut args = vec![
        "--json".to_string(),
        "--test".into(),
        "--stack-json".into(),
        stack,
        "--cap".into(),
        format!("{:.4}", request.cap),
        "--log".into(),
        log.display().to_string(),
    ];
    args.extend(models_args(&request.models));
    let command = app.shell().sidecar("shoji-runtime").map_err(|e| e.to_string())?;
    let (events, child) = command
        .args(args)
        .envs(keys)
        .set_process_group(true)
        .spawn()
        .map_err(|e| {
            noted(ledger.end_run(entry, "failed"));
            e.to_string()
        })?;
    let id = run.count.fetch_add(1, Ordering::Relaxed) + 1;
    run.live.lock().unwrap().insert(id, Live { child, entry, thread, aside: false });
    watch(app, events, id, entry);
    Ok(id)
}

/// The person's answer to a running thread's question about a command, with how much the rest of the run may do
/// without asking, as Settings has it now.
#[tauri::command]
fn answer_ask(run: State<Run>, id: u64, allow: bool, permission: Option<String>) -> Result<(), String> {
    let mut live = run.live.lock().unwrap();
    let going = live.get_mut(&id).ok_or("That thread isn't running.")?;
    let line = format!("{}\n", serde_json::json!({ "allow": allow, "permission": permission }));
    going.child.write(line.as_bytes()).map_err(|e| e.to_string())
}

/// Hands what the person wrote to a running thread to the step that's working, which reads it at its next turn.
#[tauri::command]
fn steer_run(run: State<Run>, id: u64, text: String) -> Result<(), String> {
    let mut live = run.live.lock().unwrap();
    let going = live.get_mut(&id).ok_or("That thread isn't running.")?;
    let line = format!("{}\n", serde_json::json!({ "steer": text }));
    going.child.write(line.as_bytes()).map_err(|e| e.to_string())
}

/// Ends a run's runtime and everything the runtime started: a check that's mid-run, the dev server Build
/// looks at pages through, its browser, and the person's MCP servers.
fn end(going: Live) -> Result<(), String> {
    // What left the runtime's group is found through the runtime, so before it goes.
    tree::stop_started_by(going.child.pid());
    going.child.kill().map_err(|e| e.to_string())
}

/// Off the window's own thread, since ending a run waits for its runtime to go.
#[tauri::command(async)]
fn stop_run(run: State<Run>, ledger: State<Ledger>, id: u64) -> Result<(), String> {
    let going = run.live.lock().unwrap().remove(&id);
    if let Some(going) = going {
        noted(ledger.end_run(going.entry, "stopped"));
        end(going)?;
    }
    Ok(())
}

/// Runs the person's own git in the project. Paths are taken literally, never as patterns.
fn git(repo: &str, args: &[&str]) -> Result<String, String> {
    let mut command = Command::new("git");
    command
        .args(["--literal-pathspecs", "-c", "core.quotePath=false"])
        .args(args)
        .current_dir(repo);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let out = in_turn(&mut command, GIT_WAIT).map_err(no_git)?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(plain_git(&String::from_utf8_lossy(&out.stderr)))
    }
}

/// How long a git command waits for another one to finish with the project.
const GIT_WAIT: Duration = Duration::from_secs(5);

/// Runs a git command, and again while another one holds the project's index. Shoji's own views read changes with
/// git, so an Accept pressed as a thread opens would otherwise meet them and fail. A git that can't take the lock
/// has changed nothing, so trying again is safe.
fn in_turn(command: &mut Command, wait: Duration) -> std::io::Result<std::process::Output> {
    let give_up = Instant::now() + wait;
    loop {
        let out = command.output()?;
        let busy = !out.status.success() && String::from_utf8_lossy(&out.stderr).contains("index.lock");
        if !busy || Instant::now() >= give_up {
            return Ok(out);
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// Why git itself couldn't be started, most often because it isn't installed.
fn no_git(e: std::io::Error) -> String {
    if e.kind() == std::io::ErrorKind::NotFound {
        "Shoji couldn't find git. Install it from git-scm.com, then open Shoji again.".into()
    } else {
        format!("Couldn't run git: {e}")
    }
}

/// What git said when it failed, as the person can act on it: the usual snags in words, and anything
/// else without git's "fatal:" or "error:" in front.
fn plain_git(said: &str) -> String {
    let said = said.trim();
    if said.contains("index.lock") {
        return "Another git command is busy in this project. Wait for it to finish, then try again. \
                If nothing is running, delete .git/index.lock."
            .into();
    }
    if said.contains("not a git repository") {
        return "This folder isn't a git project. Run git init in it, or open one that is.".into();
    }
    if said.contains("dubious ownership") {
        return "Git won't work in this folder because another user owns it. \
                Add it as a safe.directory in git, then try again."
            .into();
    }
    let bare = said.strip_prefix("fatal: ").or_else(|| said.strip_prefix("error: ")).unwrap_or(said);
    let mut letters = bare.chars();
    match letters.next() {
        Some(first) => first.to_uppercase().chain(letters).collect(),
        None => "Git stopped without saying why.".into(),
    }
}

/// The branch the project is on. Threads start from a branch, never a detached commit.
fn current_branch(repo: &str) -> Result<String, String> {
    let branch = git(repo, &["branch", "--show-current"])?.trim().to_string();
    if branch.is_empty() {
        Err("The project isn't on a branch. Switch to one, then start the thread again.".into())
    } else {
        Ok(branch)
    }
}

/// Checks the project is still on the thread's branch.
fn on_branch(repo: &str, branch: &str) -> Result<String, String> {
    let current = current_branch(repo)?;
    if current == branch {
        Ok(current)
    } else {
        Err(format!(
            "The project is on {current} now. Switch back to {branch} to carry on this thread."
        ))
    }
}

/// The task's first words in lower case, joined by dashes.
fn slug(task: &str) -> String {
    let mut slug = String::new();
    let words = task
        .lines()
        .next()
        .unwrap_or("")
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty());
    for word in words {
        if !slug.is_empty() && slug.len() + word.len() >= 40 {
            break;
        }
        if !slug.is_empty() {
            slug.push('-');
        }
        slug.push_str(&word.to_ascii_lowercase());
    }
    slug.truncate(40);
    if slug.is_empty() {
        "thread".into()
    } else {
        slug
    }
}

/// Accepts all of the thread's work and commits it on the thread's branch, as the person's
/// own git identity. Shoji never pushes. Returns the commit's short hash.
/// `repo` is the project itself; the commit is made in the thread's own copy when it has one.
#[tauri::command]
async fn commit_thread(
    ledger: State<'_, Ledger>,
    servers: State<'_, Servers>,
    terminals: State<'_, Terminals>,
    repo: String,
    branch: String,
    message: String,
    thread: i64,
) -> Result<String, String> {
    let workdir = ledger.workdir_of(thread).map_err(|e| e.to_string())?;
    let sha = commit(workdir.as_deref().unwrap_or(&repo), &branch, &message)?;
    noted(ledger.commit(thread, &sha, now_ms()));
    // The work is on its branch now, and the copy is put away so the branch can be checked out.
    if let Some(dir) = workdir {
        servers.stop_in(&dir);
        terminals.close_in(&dir);
        worktree::remove(&repo, &dir);
    }
    Ok(sha)
}

/// Takes back a thread's last commit, when the person presses Undo beside it: the work waits in the thread's copy
/// again, uncommitted, as it did before they accepted it. Not once the commit has been pushed, since others may have it.
#[tauri::command]
async fn uncommit_thread(run: State<'_, Run>, ledger: State<'_, Ledger>, thread: i64) -> Result<(), String> {
    if run.live.lock().unwrap().values().any(|live| live.thread == thread) {
        return Err("Stop the thread's run before undoing its commit.".into());
    }
    let place = ledger
        .place_of(thread)
        .map_err(|e| e.to_string())?
        .ok_or("Shoji has no record of this thread.")?;
    let sha = place.committed.ok_or("This thread has no commit to undo.")?;
    let dir = match place.workdir {
        Some(dir) => {
            worktree::restore(&place.repo, Path::new(&dir), &place.branch)?;
            dir
        }
        None => place.repo.clone(),
    };
    let base = scopes::base_of(&place.repo, &dir, &place.branch)?;
    uncommit(&dir, &place.branch, &sha)?;
    // A commit the thread made before this one is still there, and the ledger names it again.
    let earlier = scopes::commits(&dir, &base, &place.branch)?;
    ledger
        .set_commit(thread, earlier.first().map(|c| (c.short.as_str(), c.at)))
        .map_err(|e| e.to_string())
}

/// Pushes a committed thread's branch to the project's remote, when the person presses Push and open PR,
/// and opens the page where they open a pull request for it, with the receipt as its description unless they
/// turned that off. Shoji never pushes on its own.
#[tauri::command]
async fn push_thread(
    app: AppHandle,
    repo: String,
    branch: String,
    body: Option<String>,
    title: Option<String>,
) -> Result<push::Pushed, String> {
    let mut pushed = push::push(&repo, &branch, body.as_deref())?;
    // With GitHub's gh signed in, the pull request is opened here, so Shoji can follow its checks and comments,
    // and its page opens only when it's new. Without gh, the person opens it on the page as before.
    let mut show = true;
    if let Some(title) = title.as_deref() {
        if let Ok((pull, new)) = pr::open(&repo, &branch, title, body.as_deref().unwrap_or_default()) {
            pushed.url = Some(pull.url.clone());
            pushed.pull = Some(pull);
            show = new;
        }
    }
    if let Some(url) = pushed.url.as_deref().filter(|_| show) {
        #[allow(deprecated)]
        let _ = tauri_plugin_shell::ShellExt::shell(&app).open(url, None);
    }
    Ok(pushed)
}

/// The address to show the project's dev server at with Pick on: the same page, through Shoji's proxy, which adds
/// the picker to its pages. Only a dev server on this computer.
#[tauri::command]
async fn preview_proxy(proxies: State<'_, proxy::Proxies>, url: String) -> Result<String, String> {
    let port = proxy::start(&proxies, &url).await?;
    let parsed = url::Url::parse(&url).map_err(|e| e.to_string())?;
    let rest = &parsed[url::Position::BeforePath..];
    Ok(format!("http://127.0.0.1:{port}{rest}"))
}

/// Rewinds a thread to the start of one of its runs: its copy's files go back to the checkpoint taken then, and
/// that run and every later one leave the conversation. Their costs stay. Only the person's press does this, and
/// never past a commit, which is history the branch already holds.
#[tauri::command]
async fn rewind_thread(run: State<'_, Run>, ledger: State<'_, Ledger>, thread: i64, from_run: i64) -> Result<(), String> {
    if run.live.lock().unwrap().values().any(|live| live.thread == thread) {
        return Err("Stop the thread's run before rewinding it.".into());
    }
    let (owner, checkpoint, started, committed) = ledger
        .checkpoint_of(from_run)
        .map_err(|e| e.to_string())?
        .ok_or("That turn isn't in the ledger.")?;
    if owner != thread {
        return Err("That turn belongs to another thread.".into());
    }
    if committed.is_some_and(|at| at > started) {
        return Err("This work was committed after that turn, so it can't be rewound past the commit.".into());
    }
    let checkpoint = checkpoint.ok_or("That turn ran before Shoji kept checkpoints, so it can't be rewound to.")?;
    let dir = ledger.workdir_of(thread).map_err(|e| e.to_string())?.ok_or("This thread has no copy of its own.")?;
    checkpoint::restore(&dir, &checkpoint)?;
    ledger.rewind(thread, from_run, now_ms()).map_err(|e| e.to_string())
}

/// The pull request for a thread's branch as it stands now: its checks and what people wrote on it.
#[tauri::command]
async fn pull_request(repo: String, branch: String) -> Result<Option<pr::Pull>, String> {
    pr::state(&repo, &branch)
}

/// Where a failed GitHub Actions check failed, from the end of its job's log.
#[tauri::command]
async fn check_failure(repo: String, job: u64) -> Result<String, String> {
    pr::failure(&repo, job)
}

/// Opens a thread's pull request on GitHub. Only a pull request's own page: nothing else goes to the browser this way.
#[tauri::command]
fn open_pull_request(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || !url.contains("/pull/") {
        return Err("That isn't a pull request's page.".into());
    }
    open_in_browser(&url)
}

/// Merges a thread's pull request. Only the person's button does.
#[tauri::command]
async fn merge_pull_request(repo: String, number: u64) -> Result<(), String> {
    pr::merge(&repo, number)
}

/// Names a thread. An empty name gives it back the title Scout gave it, or its task.
#[tauri::command]
fn rename_thread(ledger: State<Ledger>, thread: i64, title: String) -> Result<(), String> {
    let title = title.trim();
    ledger
        .set_title(thread, (!title.is_empty()).then_some(title))
        .map_err(|e| e.to_string())
}

/// Keeps the stack a thread's next runs take, so a reopened thread still runs on what the person picked.
#[tauri::command]
fn set_thread_stack(ledger: State<Ledger>, thread: i64, stack: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&stack).map_err(|_| "That isn't a stack.".to_string())?;
    ledger.set_stack(thread, &stack).map_err(|e| e.to_string())
}

#[tauri::command]
fn pin_thread(ledger: State<Ledger>, thread: i64, pinned: bool) -> Result<(), String> {
    ledger.set_pinned(thread, pinned).map_err(|e| e.to_string())
}

/// Puts a thread away, or brings it back. Its copy, branch and costs all stay; the copy's dev server
/// and terminals stop, since nobody is looking at them.
#[tauri::command]
fn archive_thread(
    ledger: State<Ledger>,
    servers: State<Servers>,
    terminals: State<Terminals>,
    thread: i64,
    archived: bool,
) -> Result<(), String> {
    if archived {
        if let Some(dir) = ledger.workdir_of(thread).map_err(|e| e.to_string())? {
            servers.stop_in(&dir);
            terminals.close_in(&dir);
        }
    }
    ledger
        .set_archived(thread, archived.then(now_ms))
        .map_err(|e| e.to_string())
}

/// Throws away a thread's uncommitted work: its own copy of the project and its branch. The thread
/// stays in the ledger, put away, so Receipts still count what it cost.
#[tauri::command]
async fn discard_thread(
    ledger: State<'_, Ledger>,
    servers: State<'_, Servers>,
    terminals: State<'_, Terminals>,
    thread: i64,
) -> Result<(), String> {
    let place = ledger
        .place_of(thread)
        .map_err(|e| e.to_string())?
        .ok_or("Shoji has no record of this thread.")?;
    if place.committed.is_some() {
        return Err("This thread's work is committed, so its branch holds it. Archive the thread instead.".into());
    }
    let Some(dir) = place.workdir else {
        return Err(format!(
            "This thread worked in the project itself, so Shoji leaves {} for you to delete in git.",
            place.branch
        ));
    };
    servers.stop_in(&dir);
    terminals.close_in(&dir);
    worktree::remove(&place.repo, &dir);
    // Only Shoji's own branches, never one the person made.
    if place.branch.starts_with("shoji/") {
        let _ = git(&place.repo, &["branch", "-D", &place.branch]);
    }
    ledger.discard(thread, now_ms()).map_err(|e| e.to_string())
}

/// Tells the person, through the system, that a thread needs them, while they're looking elsewhere.
#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

/// Shows how many threads wait for the person on the app's icon: a count on macOS and Linux, a dot on
/// Windows' taskbar. Going from none to some also asks for attention, as a bounce or a flash.
#[tauri::command]
fn show_waiting(window: tauri::WebviewWindow, count: i64, before: i64) {
    let count = count.max(0);
    #[cfg(not(target_os = "windows"))]
    let _ = window.set_badge_count((count > 0).then_some(count));
    #[cfg(target_os = "windows")]
    let _ = window.set_overlay_icon((count > 0).then(waiting_dot));
    if count > before && !window.is_focused().unwrap_or(true) {
        let _ = window.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
}

/// Windows' taskbar has no count, so a waiting thread shows as a small light dot on the icon.
#[cfg(target_os = "windows")]
fn waiting_dot() -> tauri::image::Image<'static> {
    const SIZE: u32 = 16;
    let mut rgba = Vec::with_capacity((SIZE * SIZE * 4) as usize);
    for y in 0..SIZE {
        for x in 0..SIZE {
            let (dx, dy) = (x as f32 - 7.5, y as f32 - 7.5);
            let inside = dx * dx + dy * dy <= 6.5 * 6.5;
            rgba.extend_from_slice(if inside { &[0xe3, 0xe0, 0xda, 0xff] } else { &[0, 0, 0, 0] });
        }
    }
    tauri::image::Image::new_owned(rgba, SIZE, SIZE)
}

/// Scales the whole interface, for the person's text size.
#[tauri::command]
fn set_zoom(window: tauri::WebviewWindow, scale: f64) -> Result<(), String> {
    window.set_zoom(scale.clamp(0.75, 1.5)).map_err(|e| e.to_string())
}

/// Shows a folder in the system's file manager.
#[tauri::command]
fn reveal_folder(path: String) -> Result<(), String> {
    if !Path::new(&path).is_dir() {
        return Err("That folder isn't there any more.".into());
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(windows) {
        "explorer"
    } else {
        "xdg-open"
    };
    Command::new(opener).arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Starts the project's dev server in a thread's copy, with the person's command. Returns its
/// number; its output arrives as `server-output` and its end as `server-exit`.
#[tauri::command]
fn start_server(app: AppHandle, servers: State<Servers>, dir: String, command: String) -> Result<u64, String> {
    servers.start(&app, &dir, &command)
}

#[tauri::command]
fn stop_server(servers: State<Servers>, id: u64) {
    servers.stop(id);
}

/// Opens the person's shell in a thread's copy, at the given size. Returns the terminal's
/// number; what it prints arrives as `terminal-output`, and its end as `terminal-exit`.
#[tauri::command]
fn open_terminal(app: AppHandle, terminals: State<Terminals>, dir: String, cols: u16, rows: u16) -> Result<u64, String> {
    terminals.open(&app, &dir, cols, rows)
}

#[tauri::command]
fn write_terminal(terminals: State<Terminals>, id: u64, data: String) -> Result<(), String> {
    terminals.write(id, &data)
}

#[tauri::command]
fn resize_terminal(terminals: State<Terminals>, id: u64, cols: u16, rows: u16) {
    terminals.resize(id, cols, rows);
}

#[tauri::command]
fn close_terminal(terminals: State<Terminals>, id: u64) {
    terminals.close(id);
}

/// Asks where to save a CSV file, then writes it there. Returns the path, or none if cancelled.
#[tauri::command]
async fn export_csv(app: AppHandle, name: String, contents: String) -> Result<Option<String>, String> {
    let Some(path) = app
        .dialog()
        .file()
        .set_title("Export receipts")
        .set_file_name(&name)
        .add_filter("CSV", &["csv"])
        .blocking_save_file()
        .and_then(|path| path.into_path().ok())
    else {
        return Ok(None);
    };
    fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

/// The person's stack choice and its history, as the app wrote it; none before the first choice.
#[tauri::command]
fn read_stack_lock(app: AppHandle) -> Result<Option<String>, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("stack.lock");
    match fs::read_to_string(path) {
        Ok(contents) => Ok(Some(contents)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Replaces stack.lock whole, through a temporary file so a crash never leaves half of one.
#[tauri::command]
fn write_stack_lock(app: AppHandle, contents: String) -> Result<(), String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    let partial = data.join("stack.lock.partial");
    fs::write(&partial, contents).map_err(|e| e.to_string())?;
    fs::rename(&partial, data.join("stack.lock")).map_err(|e| e.to_string())
}

/// A run's events as the runtime wrote them, for reopening a past thread. Only runs the ledger
/// knows are read, and only from the app's own runs folder.
#[tauri::command]
async fn run_events(app: AppHandle, ledger: State<'_, Ledger>, run: i64) -> Result<Vec<serde_json::Value>, String> {
    let log = ledger.log_of(run).map_err(|e| e.to_string())?.ok_or("Shoji has no record of that run.")?;
    let runs = app.path().app_data_dir().map_err(|e| e.to_string())?.join("runs");
    read_events(&runs, Path::new(&log))
}

fn read_events(runs: &Path, log: &Path) -> Result<Vec<serde_json::Value>, String> {
    if !log.starts_with(runs) {
        return Err("That run's log isn't in Shoji's runs folder.".into());
    }
    // A log that's gone, such as one removed by hand, just shows nothing.
    let Ok(text) = fs::read_to_string(log) else { return Ok(Vec::new()) };
    Ok(text.lines().filter_map(|line| serde_json::from_str(line).ok()).collect())
}

/// A screenshot a run saved of a page before or after its work, as PNG bytes. Only PNGs in the app's
/// own runs folder are read.
#[tauri::command]
async fn read_shot(app: AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    let runs = app.path().app_data_dir().map_err(|e| e.to_string())?.join("runs");
    shot_bytes(&runs, Path::new(&path)).map(tauri::ipc::Response::new)
}

fn shot_bytes(runs: &Path, file: &Path) -> Result<Vec<u8>, String> {
    let runs = fs::canonicalize(runs).map_err(|e| e.to_string())?;
    // Resolved first, so a link or a .. can't lead out of the folder.
    let file = fs::canonicalize(file).map_err(|_| "That screenshot is gone.".to_string())?;
    if !file.starts_with(&runs) || file.extension().and_then(|e| e.to_str()) != Some("png") {
        return Err("That isn't a screenshot in Shoji's runs folder.".into());
    }
    fs::read(&file).map_err(|e| e.to_string())
}

/// What Clear old data would remove now: what committed or discarded threads put away over 30 days ago, and
/// trials and project notes that old, left in the runs folder, pasted images that old, the copies of committed
/// threads, and what cargo built for threads. A thread with a run going is left alone.
fn old_data(app: &AppHandle, ledger: &Ledger, run: &Run) -> Result<old::Old, String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    // A thread that is starting is busy too: its copy is being made ready for the run.
    let mut busy: Vec<i64> = run.live.lock().unwrap().values().map(|l| l.thread).collect();
    busy.extend(run.starting.lock().unwrap().iter());
    let before = now_ms() - old::OLD_MS;
    let free = |thread: &i64| !busy.contains(thread);
    let logs: Vec<String> = ledger
        .old_logs(before)
        .map_err(|e| e.to_string())?
        .into_iter()
        .filter(|(thread, _)| free(thread))
        .map(|(_, log)| log)
        .collect();
    let copies: Vec<(String, String)> = ledger
        .committed_copies()
        .map_err(|e| e.to_string())?
        .into_iter()
        .filter(|(thread, _, _)| free(thread))
        .map(|(_, repo, dir)| (repo, dir))
        .collect();
    let mut old = old::find(&data, &logs, &copies, before);
    // What cargo built for threads is made again when it's needed. A run may be using it now.
    let builds = data.join(old::BUILDS);
    if busy.is_empty() && builds.is_dir() {
        old.files.push(builds);
    }
    Ok(old)
}

/// How many bytes Clear old data would free, for Settings to say before the person clears.
#[tauri::command]
async fn old_data_size(app: AppHandle, ledger: State<'_, Ledger>, run: State<'_, Run>) -> Result<u64, String> {
    Ok(old::bytes(&old_data(&app, &ledger, &run)?))
}

/// Clears old data, when the person presses Clear in Settings, and returns the bytes it freed. The ledger is
/// never touched, so Receipts keep every cost, and neither is a project, a branch or a copy holding work.
#[tauri::command]
async fn clear_old_data(
    app: AppHandle,
    ledger: State<'_, Ledger>,
    run: State<'_, Run>,
    servers: State<'_, Servers>,
    terminals: State<'_, Terminals>,
) -> Result<u64, String> {
    let old = old_data(&app, &ledger, &run)?;
    Ok(old::clear(old, |dir| {
        servers.stop_in(dir);
        terminals.close_in(dir);
    }))
}

/// Every thread in the ledger with its runs and calls, newest first, for Receipts.
#[tauri::command]
async fn ledger_threads(ledger: State<'_, Ledger>) -> Result<Vec<ThreadRecord>, String> {
    ledger.threads().map_err(|e| e.to_string())
}

fn commit(repo: &str, branch: &str, message: &str) -> Result<String, String> {
    on_branch(repo, branch)?;
    git(repo, &["add", "--all", "."])?;
    if git(repo, &["diff", "--cached", "--quiet"]).is_ok() {
        return Err("There's nothing to commit. The project matches its last commit.".into());
    }
    git(repo, &["commit", "--quiet", "--cleanup=whitespace", "-m", message]).map_err(|e| {
        if e.contains("user.email") || e.contains("user.name") {
            "Git doesn't know who you are yet. Set user.name and user.email in git, then commit again."
                .to_string()
        } else {
            e
        }
    })?;
    Ok(git(repo, &["rev-parse", "--short", "HEAD"])?.trim().to_string())
}

/// Takes the branch's last commit back and leaves its changes in the files, when it's the commit `sha` and no remote
/// has it.
fn uncommit(dir: &str, branch: &str, sha: &str) -> Result<(), String> {
    on_branch(dir, branch)?;
    if git(dir, &["rev-parse", "HEAD"])? != git(dir, &["rev-parse", &format!("{sha}^{{commit}}")])? {
        return Err(format!("{branch} has newer commits than {sha}, so Shoji leaves it as it is."));
    }
    if !git(dir, &["branch", "--remotes", "--contains", "HEAD"])?.trim().is_empty() {
        return Err("This commit has been pushed, so Shoji leaves it as it is. Ask for a change instead.".into());
    }
    git(dir, &["reset", "--quiet", "--mixed", "HEAD~1"]).map(|_| ())
}

fn names(list: &str) -> Vec<String> {
    list.lines().filter(|l| !l.is_empty()).map(str::to_string).collect()
}

#[derive(Debug, Serialize)]
struct ProjectChanges {
    /// Every change against the last commit, as a unified diff.
    diff: String,
    /// Changed files the person has accepted, which git holds as staged.
    accepted: Vec<String>,
}

/// What the project changed since its last commit. New files are marked as intended,
/// so they show in the diff without being staged.
#[tauri::command]
async fn changes(repo: String) -> Result<ProjectChanges, String> {
    read_changes(&repo)
}

fn read_changes(repo: &str) -> Result<ProjectChanges, String> {
    git(repo, &["add", "--all", "--intent-to-add", "."])?;
    let diff = git(repo, &["diff", "HEAD", "--no-color", "--no-ext-diff", "--no-renames"])?;
    let changed = names(&git(repo, &["diff", "HEAD", "--name-only", "--no-renames"])?);
    let unstaged = names(&git(repo, &["diff", "--name-only", "--no-renames"])?);
    let accepted = changed.into_iter().filter(|f| !unstaged.contains(f)).collect();
    Ok(ProjectChanges { diff, accepted })
}

/// Where a thread's views are read: its own copy while it has one, or the project once the copy is put away after
/// a commit, where the branch and its commits still are. Older threads that work in the project itself have no
/// views but their uncommitted changes.
struct Copy {
    repo: String,
    dir: String,
    branch: String,
    /// The copy is there, so a view runs up to its files as they are now, not only to the branch's last commit.
    live: bool,
}

fn copy_of(ledger: &Ledger, thread: i64) -> Result<Copy, String> {
    let place = ledger.place_of(thread).map_err(|e| e.to_string())?.ok_or("That thread isn't in the ledger.")?;
    let workdir = place.workdir.ok_or("This thread works in the project itself, so it shows only what isn't committed.")?;
    let live = Path::new(&workdir).is_dir();
    Ok(Copy { dir: if live { workdir } else { place.repo.clone() }, repo: place.repo, branch: place.branch, live })
}

/// The views a thread's Code has besides its uncommitted changes: its last turn and the commits on its branch.
#[tauri::command]
async fn diff_scopes(ledger: State<'_, Ledger>, thread: i64) -> Result<scopes::Scopes, String> {
    let Ok(copy) = copy_of(&ledger, thread) else {
        return Ok(scopes::Scopes { turn: false, commits: Vec::new() });
    };
    let turn = ledger.last_built_checkpoint(thread).map_err(|e| e.to_string())?.is_some();
    let base = scopes::base_of(&copy.repo, &copy.dir, &copy.branch)?;
    Ok(scopes::Scopes { turn, commits: scopes::commits(&copy.dir, &base, &copy.branch)? })
}

/// One of a thread's views as a diff: "turn" for what its last turn that built changed, "branch" for everything
/// since its branch was made, or "commit" for the commit `sha` on its branch.
#[tauri::command]
async fn scoped_diff(ledger: State<'_, Ledger>, thread: i64, scope: String, sha: Option<String>) -> Result<String, String> {
    let copy = copy_of(&ledger, thread)?;
    let upto = if copy.live { None } else { Some(copy.branch.as_str()) };
    match scope.as_str() {
        "turn" => {
            let checkpoint = ledger
                .last_built_checkpoint(thread)
                .map_err(|e| e.to_string())?
                .ok_or("This thread's last turn ran before Shoji kept checkpoints.")?;
            scopes::since(&copy.dir, &checkpoint, upto)
        }
        "branch" => scopes::since(&copy.dir, &scopes::base_of(&copy.repo, &copy.dir, &copy.branch)?, upto),
        "commit" => {
            let sha = sha.ok_or("No commit was named.")?;
            let base = scopes::base_of(&copy.repo, &copy.dir, &copy.branch)?;
            scopes::commit(&copy.dir, &sha, &scopes::commits(&copy.dir, &base, &copy.branch)?)
        }
        other => Err(format!("{other} isn't a view of a thread's changes.")),
    }
}

/// Most files the task box offers to mention; a project bigger than this offers the first ones git lists.
const MOST_FILES: usize = 20_000;

/// The project's files, as git sees them: committed or new, leaving out what .gitignore ignores.
/// The task box offers them after an @.
#[tauri::command]
async fn project_files(repo: String) -> Result<Vec<String>, String> {
    list_files(&repo)
}

fn list_files(repo: &str) -> Result<Vec<String>, String> {
    let listed = git(repo, &["ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate"])?;
    let mut files = names(&listed);
    files.sort();
    files.truncate(MOST_FILES);
    Ok(files)
}

/// Refuses a path that isn't one of the project's current changes.
fn changed_file(repo: &str, path: &str) -> Result<(), String> {
    let inside = Path::new(path)
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    let changed = names(&git(repo, &["diff", "HEAD", "--name-only", "--no-renames"])?);
    if inside && changed.iter().any(|f| f == path) {
        Ok(())
    } else {
        Err(format!("{path} isn't one of this project's changes."))
    }
}

/// Keeps a file's changes by staging it, ready for the commit.
#[tauri::command]
async fn accept_file(repo: String, path: String) -> Result<(), String> {
    changed_file(&repo, &path)?;
    git(&repo, &["add", "--", &path]).map(|_| ())
}

/// Largest file the editor opens. Anything bigger isn't a small edit.
const MOST_EDITED: u64 = 1_000_000;

/// One of the thread's changed files, as text, for the person to edit by hand.
#[tauri::command]
async fn read_file(repo: String, path: String) -> Result<String, String> {
    let file = editable(&repo, &path)?;
    String::from_utf8(fs::read(file).map_err(|e| e.to_string())?)
        .map_err(|_| format!("{path} isn't text, so it can't be edited here."))
}

/// Saves the person's own edit to one of the thread's changed files.
#[tauri::command]
async fn write_file(repo: String, path: String, contents: String) -> Result<(), String> {
    let file = editable(&repo, &path)?;
    fs::write(file, contents).map_err(|e| e.to_string())
}

/// A changed file that's still there as a plain file of editable size, never a link elsewhere.
fn editable(repo: &str, path: &str) -> Result<std::path::PathBuf, String> {
    changed_file(repo, path)?;
    let file = Path::new(repo).join(path);
    let meta = fs::symlink_metadata(&file).map_err(|_| format!("{path} was removed, so there's nothing to edit."))?;
    if !meta.file_type().is_file() {
        return Err(format!("{path} isn't a plain file, so it can't be edited here."));
    }
    if meta.len() > MOST_EDITED {
        return Err(format!("{path} is too big to edit here."));
    }
    Ok(file)
}

/// Puts a file back as it was at the last commit. A file the thread created is removed.
#[tauri::command]
async fn revert_file(repo: String, path: String) -> Result<(), String> {
    revert(&repo, &path)
}

fn revert(repo: &str, path: &str) -> Result<(), String> {
    changed_file(repo, path)?;
    if git(repo, &["cat-file", "-e", &format!("HEAD:{path}")]).is_ok() {
        git(repo, &["restore", "--source=HEAD", "--staged", "--worktree", "--", path])?;
    } else {
        git(repo, &["rm", "--cached", "--force", "--quiet", "--", path])?;
        match fs::remove_file(Path::new(repo).join(path)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    if redirection::left() {
        return;
    }
    #[cfg(unix)]
    shell_path::adopt();
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        // Signatures are checked against the public key in tauri.conf.json; see updates.rs.
        .plugin(tauri_plugin_updater::Builder::new().build())
        // The window opens at the size and place it closed at. Only those: the title bar stays Shoji's own.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .manage(Run::default())
        .manage(Servers::default())
        .manage(Terminals::default())
        .manage(proxy::Proxies::default())
        .manage(phone::Phone::default())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            fs::create_dir_all(&data)?;
            let path = data.join("shoji.db");
            // A ledger that can't be read is set aside, not lost, so the app still opens.
            let ledger = Ledger::open(&path).or_else(|e| {
                eprintln!("ledger: {e}");
                fs::rename(&path, data.join(format!("shoji-unreadable-{}.db", now_ms())))
                    .map_err(|e| e.to_string())?;
                Ledger::open(&path).map_err(|e| e.to_string())
            })?;
            app.manage(ledger);
            app.manage(chatgpt::Store::new(data.join("chatgpt.json")));
            #[cfg(target_os = "macos")]
            if let Some(window) = app.get_webview_window("main") {
                titlebar::keep_buttons_centred(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            key_status,
            save_key,
            use_shell_key,
            forget_key,
            report_problem,
            ollama_models,
            agent_clis,
            local_models,
            chatgpt_status,
            chatgpt_sign_in,
            chatgpt_sign_out,
            chatgpt_models,
            chatgpt_manage_usage,
            openrouter_connect,
            openrouter_models,
            gemini_models,
            practice_project,
            pick_project,
            found_projects,
            pick_attachments,
            save_attachment,
            start_run,
            start_trial,
            start_notes,
            start_test,
            stop_run,
            answer_ask,
            steer_run,
            changes,
            project_files,
            slash::project_commands,
            push_thread,
            preview_proxy,
            rewind_thread,
            pull_request,
            check_failure,
            merge_pull_request,
            open_pull_request,
            diff_scopes,
            scoped_diff,
            accept_file,
            revert_file,
            commit_thread,
            uncommit_thread,
            rename_thread,
            pin_thread,
            set_thread_stack,
            archive_thread,
            discard_thread,
            reveal_folder,
            notify,
            show_waiting,
            set_zoom,
            ledger_threads,
            old_data_size,
            clear_old_data,
            run_events,
            read_shot,
            export_csv,
            read_stack_lock,
            write_stack_lock,
            start_server,
            stop_server,
            read_file,
            write_file,
            open_terminal,
            write_terminal,
            resize_terminal,
            close_terminal,
            phone::open_phone,
            phone::close_phone,
            phone::new_phone_key,
            phone::answer_phone,
            updates::check_update,
            updates::install_update
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Dev servers are the person's own processes, so they go when Shoji does. So does every run still
            // going, with what it started: left alone, a runtime carried on, and spent, after the window closed.
            // Each is marked now as the next launch would mark it, so the thread can be picked up from there.
            if let tauri::RunEvent::Exit = event {
                let going: Vec<Live> = app.state::<Run>().live.lock().unwrap().drain().map(|(_, live)| live).collect();
                for live in going {
                    noted(app.state::<Ledger>().end_run(live.entry, "interrupted"));
                    let _ = end(live);
                }
                app.state::<Servers>().stop_all();
                app.state::<Terminals>().close_all();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How many sleeps of this length are running. The odd length marks them apart from any other test's.
    #[cfg(target_os = "linux")]
    fn sleeping(length: &str) -> usize {
        let found = Command::new("pgrep").args(["-f", &format!("^sleep {length}$")]).output().unwrap().stdout;
        String::from_utf8_lossy(&found).lines().count()
    }

    /// `setsid` is how a shell script leaves its group, as the runtime's dev server does, and only Linux is
    /// sure to have it.
    #[cfg(target_os = "linux")]
    #[test]
    fn ending_a_run_ends_what_its_runtime_started_in_its_group_and_out_of_it() {
        let wait_for = |done: &dyn Fn() -> bool| {
            let started = std::time::Instant::now();
            while !done() && started.elapsed() < std::time::Duration::from_secs(8) {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
        };
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_shell::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        // Stands in for the runtime: a check with a child of its own, and a dev server that left the group.
        let (_events, child) = app
            .shell()
            .command("sh")
            .args(["-c", "sh -c 'sleep 3143 & sleep 3143; wait' & setsid sh -c 'sleep 3143 & sleep 3143; wait' & wait"])
            .set_process_group(true)
            .spawn()
            .unwrap();
        wait_for(&|| sleeping("3143") == 4);
        assert_eq!(sleeping("3143"), 4);

        end(Live { child, entry: 0, thread: 0, aside: false }).unwrap();
        wait_for(&|| sleeping("3143") == 0);
        assert_eq!(sleeping("3143"), 0, "something the runtime started outlived the run");
    }

    #[test]
    fn a_thread_starts_one_run_at_a_time_and_is_free_again_when_the_start_ends() {
        let run = Run::default();
        let first = run.reserve(Some(7), false).unwrap();
        assert_eq!(run.reserve(Some(7), false).err().as_deref(), Some("This thread is already running."));
        // Another thread, and a new task that has no thread yet, start alongside it.
        let other = run.reserve(Some(8), false).unwrap();
        let new_task = run.reserve(None, false).unwrap();
        drop((other, new_task));
        // Live or failed, the start is over, and the thread can run again.
        drop(first);
        assert!(run.reserve(Some(7), false).is_ok());
        assert!(run.starting.lock().unwrap().is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn an_aside_goes_beside_the_work_but_one_at_a_time() {
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_shell::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let live = |aside: bool| {
            let (_events, child) = app.shell().command("sleep").args(["3144"]).spawn().unwrap();
            Live { child, entry: 0, thread: 7, aside }
        };
        let run = Run::default();
        run.live.lock().unwrap().insert(1, live(false));
        // The work is going: another run is refused, a question on the side is not, and it holds nothing.
        assert_eq!(run.reserve(Some(7), false).err().as_deref(), Some("This thread is already running."));
        drop(run.reserve(Some(7), true).unwrap());
        assert!(run.starting.lock().unwrap().is_empty());

        run.live.lock().unwrap().insert(2, live(true));
        assert_eq!(
            run.reserve(Some(7), true).err().as_deref(),
            Some("This thread is already answering a question on the side.")
        );
        // With only the aside going, the work can carry on.
        let work = run.live.lock().unwrap().remove(&1).unwrap();
        end(work).unwrap();
        assert!(run.reserve(Some(7), false).is_ok());
        end(run.live.lock().unwrap().remove(&2).unwrap()).unwrap();
    }

    /// A throwaway repository with two committed files.
    fn repo(name: &str) -> String {
        let dir = std::env::temp_dir().join(format!("shoji-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let root = dir.display().to_string();
        fs::write(dir.join("a.txt"), "one\n").unwrap();
        fs::write(dir.join("b.txt"), "two\n").unwrap();
        git(&root, &["init", "-q"]).unwrap();
        git(&root, &["add", "."]).unwrap();
        git(&root, &["-c", "user.name=t", "-c", "user.email=t@e", "commit", "-qm", "start"]).unwrap();
        root
    }

    #[test]
    fn git_waits_for_another_git_command_to_finish() {
        let root = repo("git-busy");
        let lock = std::path::Path::new(&root).join(".git/index.lock");
        fs::write(std::path::Path::new(&root).join("a.txt"), "changed\n").unwrap();
        fs::write(&lock, "").unwrap();
        let held = lock.clone();
        let other = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            fs::remove_file(held).unwrap();
        });
        let branch = current_branch(&root).unwrap();
        git(&root, &["config", "user.name", "t"]).unwrap();
        git(&root, &["config", "user.email", "t@e"]).unwrap();
        commit(&root, &branch, "Change a").unwrap();
        other.join().unwrap();

        // A lock nobody lets go of still ends in git's own answer.
        fs::write(&lock, "").unwrap();
        let mut add = Command::new("git");
        add.args(["add", "."]).current_dir(&root);
        let out = in_turn(&mut add, Duration::from_millis(120)).unwrap();
        assert!(plain_git(&String::from_utf8_lossy(&out.stderr)).starts_with("Another git command is busy"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn says_what_git_s_usual_failures_mean() {
        let dir = std::env::temp_dir().join(format!("shoji-not-git-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let said = git(&dir.display().to_string(), &["status"]).unwrap_err();
        if !said.contains("safe.directory") {
            assert_eq!(said, "This folder isn't a git project. Run git init in it, or open one that is.");
        }
        let _ = fs::remove_dir_all(&dir);

        let locked = plain_git("fatal: Unable to create '/p/.git/index.lock': File exists.");
        assert!(locked.starts_with("Another git command is busy"));
        assert_eq!(plain_git("fatal: pathspec 'x' did not match any files\n"), "Pathspec 'x' did not match any files");
        assert_eq!(plain_git(""), "Git stopped without saying why.");
    }

    #[test]
    fn passes_private_patterns_and_an_empty_list_as_keeping_nothing() {
        assert!(private_args(&None).is_empty());
        assert_eq!(private_args(&Some(vec![])), vec!["--private="]);
        assert_eq!(
            private_args(&Some(vec![".env".into(), "--help".into()])),
            vec!["--private=.env", "--private=--help"]
        );
    }

    #[test]
    fn lists_committed_and_new_files_but_not_ignored_ones() {
        let root = repo("files");
        let dir = Path::new(&root);
        fs::write(dir.join(".gitignore"), "build/\n").unwrap();
        fs::create_dir_all(dir.join("build")).unwrap();
        fs::write(dir.join("build/out.js"), "").unwrap();
        fs::write(dir.join("new.txt"), "").unwrap();
        let files = list_files(&root).unwrap();
        assert_eq!(files, vec![".gitignore", "a.txt", "b.txt", "new.txt"]);
    }

    #[test]
    fn passes_the_model_list_as_one_joined_flag() {
        assert!(models_args(&None).is_empty());
        let list = serde_json::json!({ "version": 1, "models": {} });
        assert_eq!(models_args(&Some(list)), vec![r#"--models-json={"models":{},"version":1}"#]);
        let servers = serde_json::json!({ "mcpServers": { "docs": { "url": "https://x.example/mcp" } } });
        assert_eq!(mcp_args(&Some(servers)), vec![r#"--mcp-json={"mcpServers":{"docs":{"url":"https://x.example/mcp"}}}"#]);
    }

    #[test]
    fn reads_a_runs_events_only_from_the_runs_folder() {
        let runs = std::env::temp_dir().join(format!("shoji-runs-{}", std::process::id()));
        fs::create_dir_all(&runs).unwrap();
        let log = runs.join("1.jsonl");
        fs::write(&log, "{\"type\":\"tool\"}\nnot json\n{\"type\":\"result\"}\n").unwrap();
        let events = read_events(&runs, &log).unwrap();
        assert_eq!(events.len(), 2);
        assert_eq!(events[1]["type"], "result");
        assert!(read_events(&runs, &runs.join("gone.jsonl")).unwrap().is_empty());
        assert!(read_events(&runs, Path::new("/etc/passwd")).is_err());
    }

    #[test]
    fn reads_only_screenshots_in_the_runs_folder() {
        let root = std::env::temp_dir().join(format!("shoji-shots-{}", std::process::id()));
        let runs = root.join("runs");
        fs::create_dir_all(runs.join("1-shots")).unwrap();
        let shot = runs.join("1-shots").join("after-1-360.png");
        fs::write(&shot, b"png").unwrap();
        fs::write(runs.join("1.jsonl"), "{}").unwrap();
        fs::write(root.join("outside.png"), b"png").unwrap();
        assert_eq!(shot_bytes(&runs, &shot).unwrap(), b"png");
        assert!(shot_bytes(&runs, &runs.join("1.jsonl")).is_err());
        assert!(shot_bytes(&runs, &runs.join("1-shots/../../outside.png")).is_err());
        assert!(shot_bytes(&runs, &runs.join("gone.png")).is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn keeps_attachment_names_inside_their_folder() {
        assert_eq!(attachment_name("Screenshot 2026-10-30 at 9.41.png"), "Screenshot-2026-10-30-at-9.41.png");
        assert_eq!(attachment_name("../../etc/passwd"), "-..-etc-passwd");
        assert_eq!(attachment_name("..\\..\\x.png"), "-..-x.png");
        assert_eq!(attachment_name(""), "pasted.png");
    }

    #[test]
    fn lists_changes_and_accepts_one_file() {
        let root = repo("accept");
        fs::write(Path::new(&root).join("a.txt"), "one, changed\n").unwrap();
        fs::write(Path::new(&root).join("new.txt"), "new\n").unwrap();

        let before = read_changes(&root).unwrap();
        assert!(before.diff.contains("+one, changed"));
        assert!(before.diff.contains("+new"));
        assert!(before.accepted.is_empty());

        changed_file(&root, "a.txt").unwrap();
        git(&root, &["add", "--", "a.txt"]).unwrap();
        assert_eq!(read_changes(&root).unwrap().accepted, vec!["a.txt"]);
    }

    #[test]
    fn edits_only_changed_plain_files() {
        let root = repo("edit");
        fs::write(Path::new(&root).join("a.txt"), "changed\n").unwrap();
        let read = |path: &str| tauri::async_runtime::block_on(read_file(root.clone(), path.into()));
        let write =
            |path: &str, text: &str| tauri::async_runtime::block_on(write_file(root.clone(), path.into(), text.into()));
        assert_eq!(read("a.txt").unwrap(), "changed\n");
        write("a.txt", "by hand\n").unwrap();
        assert_eq!(fs::read_to_string(Path::new(&root).join("a.txt")).unwrap(), "by hand\n");
        // Unchanged files and paths outside the project aren't the thread's to edit.
        assert!(read("b.txt").unwrap_err().contains("isn't one of this project's changes"));
        assert!(write("../a.txt", "x").is_err());
        fs::write(Path::new(&root).join("bin.dat"), [0xff, 0xfe, 0x00]).unwrap();
        // Code reads the changes first, which marks new files so they count.
        read_changes(&root).unwrap();
        assert!(read("bin.dat").unwrap_err().contains("isn't text"));
    }

    #[test]
    fn reverts_edited_and_new_files() {
        let root = repo("revert");
        fs::write(Path::new(&root).join("a.txt"), "one, changed\n").unwrap();
        fs::write(Path::new(&root).join("new.txt"), "new\n").unwrap();
        read_changes(&root).unwrap();

        revert(&root, "a.txt").unwrap();
        revert(&root, "new.txt").unwrap();
        assert_eq!(fs::read_to_string(Path::new(&root).join("a.txt")).unwrap(), "one\n");
        assert!(!Path::new(&root).join("new.txt").exists());
        assert_eq!(read_changes(&root).unwrap().diff, "");
    }

    #[test]
    fn names_a_new_branch_after_the_task() {
        assert_eq!(slug("Add a FAQ section to the pricing page"), "add-a-faq-section-to-the-pricing-page");
        assert_eq!(slug("Fix: the café's footer!\nMore detail"), "fix-the-caf-s-footer");
        assert_eq!(slug("…"), "thread");
        assert!(slug(&"word ".repeat(30)).len() <= 40);
    }

    #[test]
    fn commits_the_thread_on_its_branch() {
        let root = repo("commit");
        git(&root, &["config", "user.name", "Bob"]).unwrap();
        git(&root, &["config", "user.email", "bob@example.com"]).unwrap();
        let branch = "shoji/change-a".to_string();
        git(&root, &["switch", "--quiet", "-c", &branch]).unwrap();
        fs::write(Path::new(&root).join("a.txt"), "one, changed\n").unwrap();
        fs::write(Path::new(&root).join("new.txt"), "new\n").unwrap();
        read_changes(&root).unwrap();

        assert!(commit(&root, "other", "x").unwrap_err().contains("Switch back"));
        let sha = commit(&root, &branch, "Change a\n\nShoji-Cost: $0.0100").unwrap();
        assert_eq!(git(&root, &["rev-parse", "--short", "HEAD"]).unwrap().trim(), sha);
        assert_eq!(git(&root, &["log", "-1", "--format=%an %s"]).unwrap().trim(), "Bob Change a");
        assert_eq!(git(&root, &["status", "--porcelain"]).unwrap(), "");
        assert!(commit(&root, &branch, "again").unwrap_err().contains("nothing to commit"));
    }

    #[test]
    fn takes_back_the_last_commit_and_keeps_its_work() {
        let root = repo("uncommit");
        git(&root, &["config", "user.name", "Bob"]).unwrap();
        git(&root, &["config", "user.email", "bob@example.com"]).unwrap();
        let branch = "shoji/change-a".to_string();
        git(&root, &["switch", "--quiet", "-c", &branch]).unwrap();
        let before = git(&root, &["rev-parse", "HEAD"]).unwrap();
        fs::write(Path::new(&root).join("a.txt"), "one, changed\n").unwrap();
        fs::write(Path::new(&root).join("new.txt"), "new\n").unwrap();
        let work = read_changes(&root).unwrap().diff;
        let sha = commit(&root, &branch, "Change a").unwrap();

        uncommit(&root, &branch, &sha).unwrap();
        assert_eq!(git(&root, &["rev-parse", "HEAD"]).unwrap(), before);
        assert_eq!(read_changes(&root).unwrap().diff, work);

        // Not under a commit made since, and not once a remote has it.
        let sha = commit(&root, &branch, "Change a").unwrap();
        fs::write(Path::new(&root).join("a.txt"), "two\n").unwrap();
        let newer = commit(&root, &branch, "Change it again").unwrap();
        assert!(uncommit(&root, &branch, &sha).unwrap_err().contains("newer commits"));
        git(&root, &["update-ref", "refs/remotes/origin/shoji/change-a", "HEAD"]).unwrap();
        assert!(uncommit(&root, &branch, &newer).unwrap_err().contains("pushed"));
    }

    #[test]
    fn refuses_files_outside_the_changes() {
        let root = repo("refuse");
        fs::write(Path::new(&root).join("a.txt"), "changed\n").unwrap();
        assert!(revert(&root, "b.txt").is_err());
        assert!(revert(&root, "../a.txt").is_err());
        assert_eq!(fs::read_to_string(Path::new(&root).join("b.txt")).unwrap(), "two\n");
    }
}
