use std::fs::OpenOptions;
use std::io::Write;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_window_state::StateFlags;

/// Tauri's `path().resolve(.., Resource)` returns a Windows extended-length
/// ("verbatim") path, `\\?\C:\...`. That works for the OS, but it leaks into
/// child processes' argv[0] and shows up verbatim in e.g. a `--version`
/// banner surfaced in the UI. Strip the prefix for a clean path -- the
/// non-verbatim form is equivalent for every path this app resolves (all
/// short, all local).
fn clean_resource_path(p: std::path::PathBuf) -> String {
  let s = p.to_string_lossy().to_string();
  s.strip_prefix(r"\\?\UNC\")
    .map(|rest| format!(r"\\{rest}"))
    .or_else(|| s.strip_prefix(r"\\?\").map(str::to_string))
    .unwrap_or(s)
}

/// Mirrors engine-core's paths.ts logsDir() (CODEBIUS_APP_DATA_DIR override,
/// else %PROGRAMDATA%\arkode\logs) without depending on any TypeScript code
/// -- this is Rust-side only, used solely to find where to append the
/// sidecar's own stdout/stderr.
fn logs_dir() -> std::path::PathBuf {
  let app_data_dir = std::env::var("CODEBIUS_APP_DATA_DIR").unwrap_or_else(|_| {
    let program_data = std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".to_string());
    format!("{program_data}\\arkode")
  });
  std::path::PathBuf::from(app_data_dir).join("logs")
}

/// Holds the spawned engine-cli sidecar's handle so it can be killed when
/// the app exits — a real install has no dev-time process to fall back on,
/// so an unclean shutdown here would leave an orphaned `engine-cli.exe serve`
/// silently holding the port and the SQLite file.
struct EngineProcess(Mutex<Option<CommandChild>>);

/// The backend's actual bound port, as the frontend's fetch clients need to
/// know it — not always 4287, since engine-cli's `serve` command falls back
/// to an OS-assigned free port if 4287 is already taken on this machine
/// (see the PORT= line parsing below). A watch channel, not a plain Mutex,
/// because get_api_port (below) needs to be able to *wait* for the value:
/// the frontend calls it essentially immediately on startup, likely before
/// the sidecar has even printed its port yet.
struct ApiPort(tokio::sync::watch::Sender<Option<u16>>);

/// Resolves the local backend's actual port. In dev (`tauri dev`), nothing
/// here ever spawns a sidecar -- the documented dev workflow starts
/// `engine-cli serve --port 4287` by hand in a separate terminal (see
/// CLAUDE.md's "UI" section) -- so ApiPort is pre-seeded with the
/// conventional 4287 and this returns immediately. In production, the real
/// spawned sidecar may have fallen back to a different port, so this waits
/// (bounded) for that port to actually be known.
#[tauri::command]
async fn get_api_port(state: tauri::State<'_, ApiPort>) -> Result<u16, String> {
  let mut rx = state.0.subscribe();
  if let Some(port) = *rx.borrow() {
    return Ok(port);
  }
  tokio::time::timeout(std::time::Duration::from_secs(15), async {
    loop {
      if rx.changed().await.is_err() {
        return Err("the backend's port channel closed before a port was reported".to_string());
      }
      if let Some(port) = *rx.borrow() {
        return Ok(port);
      }
    }
  })
  .await
  .map_err(|_| "timed out waiting for the backend to report its port -- it may have failed to start (check sidecar.log)".to_string())?
}

/// Registers a task's Windows Scheduled Task by shelling out to the
/// installed engine-cli.exe's own `scheduler:install` -- elevated, via a
/// single UAC prompt (ShellExecuteW "runas" under the hood, wrapped by the
/// `runas` crate), rather than requiring this whole app to run elevated at
/// all times. Mirrors the exact manual flow already verified by hand
/// (Start-Process -Verb RunAs) -- the underlying scheduling logic stays in
/// engine-core/engine-cli, this command only ever triggers the privileged
/// process, never touches Task Scheduler or the database directly itself.
///
/// `task_id` reaches the child process as a separate argv element (never
/// concatenated into a shell string), so there's no injection surface
/// regardless of its content -- it's expected to be a UUID from the
/// database either way.
///
/// Dev-mode (`tauri dev`) has no installed engine-cli.exe sibling to shell
/// out to -- current_exe() there points into a cargo target directory, not
/// a real install -- so this is production-only, matching every other
/// production-only branch in this file (the sidecar spawn above).
#[tauri::command]
async fn register_task_schedule(task_id: String) -> Result<(), String> {
  if cfg!(debug_assertions) {
    return Err(
      "No disponible en modo desarrollo -- corré esto desde una terminal elevada: engine-cli scheduler:install <taskId>".to_string(),
    );
  }

  let exe_dir = std::env::current_exe()
    .map_err(|e| format!("No se pudo resolver la ruta de la app: {e}"))?
    .parent()
    .map(|p| p.to_path_buf())
    .ok_or_else(|| "No se pudo resolver la carpeta de instalación.".to_string())?;
  let engine_cli = exe_dir.join("engine-cli.exe");

  let status = tauri::async_runtime::spawn_blocking(move || {
    runas::Command::new(&engine_cli)
      .arg("scheduler:install")
      .arg(&task_id)
      .status()
  })
  .await
  .map_err(|e| format!("Error interno esperando el proceso elevado: {e}"))?
  .map_err(|e| format!("No se pudo iniciar engine-cli.exe elevado (¿cancelaste el aviso de administrador de Windows?): {e}"))?;

  if status.success() {
    Ok(())
  } else {
    Err(format!(
      "engine-cli.exe scheduler:install terminó con un error (código {:?}) -- revisá que la tarea exista y tenga un horario configurado.",
      status.code()
    ))
  }
}

/// The removal-side mirror of register_task_schedule — deactivating a task
/// in arkode never touches Task Scheduler on its own (it's a plain DB
/// update, no elevation needed), so a task that *was* registered stays
/// registered after being deactivated. isTaskDue() already checks
/// is_active, so a stale registration can never actually run anything —
/// this exists purely so Task Scheduler doesn't accumulate dead entries,
/// not because leaving one behind is unsafe. Same one-UAC-prompt-per-action
/// shape as register_task_schedule; see that command's own doc comment for
/// the full reasoning (dev-mode gate, argv-safety, why elevation is scoped
/// to just this one call instead of the whole app).
#[tauri::command]
async fn unregister_task_schedule(task_id: String) -> Result<(), String> {
  if cfg!(debug_assertions) {
    return Err(
      "No disponible en modo desarrollo -- corré esto desde una terminal elevada: engine-cli scheduler:uninstall <taskId>".to_string(),
    );
  }

  let exe_dir = std::env::current_exe()
    .map_err(|e| format!("No se pudo resolver la ruta de la app: {e}"))?
    .parent()
    .map(|p| p.to_path_buf())
    .ok_or_else(|| "No se pudo resolver la carpeta de instalación.".to_string())?;
  let engine_cli = exe_dir.join("engine-cli.exe");

  let status = tauri::async_runtime::spawn_blocking(move || {
    runas::Command::new(&engine_cli)
      .arg("scheduler:uninstall")
      .arg(&task_id)
      .status()
  })
  .await
  .map_err(|e| format!("Error interno esperando el proceso elevado: {e}"))?
  .map_err(|e| format!("No se pudo iniciar engine-cli.exe elevado (¿cancelaste el aviso de administrador de Windows?): {e}"))?;

  if status.success() {
    Ok(())
  } else {
    Err(format!(
      "engine-cli.exe scheduler:uninstall terminó con un error (código {:?}).",
      status.code()
    ))
  }
}

/// Shared implementation for the file-backup scheduler commands — same
/// one-UAC-prompt, production-only, argv-safe shape as
/// register_task_schedule above (see its doc comment), differing only in
/// which engine-cli subcommand is invoked.
async fn run_elevated_file_task_scheduler(subcommand: &'static str, task_id: String) -> Result<(), String> {
  if cfg!(debug_assertions) {
    return Err(format!(
      "No disponible en modo desarrollo -- corré esto desde una terminal elevada: engine-cli {subcommand} <taskId>"
    ));
  }

  let exe_dir = std::env::current_exe()
    .map_err(|e| format!("No se pudo resolver la ruta de la app: {e}"))?
    .parent()
    .map(|p| p.to_path_buf())
    .ok_or_else(|| "No se pudo resolver la carpeta de instalación.".to_string())?;
  let engine_cli = exe_dir.join("engine-cli.exe");

  let status = tauri::async_runtime::spawn_blocking(move || {
    runas::Command::new(&engine_cli).arg(subcommand).arg(&task_id).status()
  })
  .await
  .map_err(|e| format!("Error interno esperando el proceso elevado: {e}"))?
  .map_err(|e| format!("No se pudo iniciar engine-cli.exe elevado (¿cancelaste el aviso de administrador de Windows?): {e}"))?;

  if status.success() {
    Ok(())
  } else {
    Err(format!(
      "engine-cli.exe {subcommand} terminó con un error (código {:?}).",
      status.code()
    ))
  }
}

#[tauri::command]
async fn register_file_task_schedule(task_id: String) -> Result<(), String> {
  run_elevated_file_task_scheduler("file-task:scheduler:install", task_id).await
}

#[tauri::command]
async fn unregister_file_task_schedule(task_id: String) -> Result<(), String> {
  run_elevated_file_task_scheduler("file-task:scheduler:uninstall", task_id).await
}

fn installed_engine_cli() -> Result<std::path::PathBuf, String> {
  Ok(
    std::env::current_exe()
      .map_err(|e| format!("No se pudo resolver la ruta de la app: {e}"))?
      .parent()
      .ok_or_else(|| "No se pudo resolver la carpeta de instalación.".to_string())?
      .join("engine-cli.exe"),
  )
}

/// Runs `engine-cli <subcommand>` elevated (one UAC prompt) — for the
/// arkode-scheduler service control actions (restart / reinstall). Same
/// production-only, argv-safe shape as run_elevated_file_task_scheduler.
async fn run_elevated_engine_cli(subcommand: &'static str) -> Result<(), String> {
  if cfg!(debug_assertions) {
    return Err(format!(
      "No disponible en modo desarrollo -- corré esto desde una terminal elevada: engine-cli {subcommand}"
    ));
  }
  let engine_cli = installed_engine_cli()?;
  let status = tauri::async_runtime::spawn_blocking(move || runas::Command::new(&engine_cli).arg(subcommand).status())
    .await
    .map_err(|e| format!("Error interno esperando el proceso elevado: {e}"))?
    .map_err(|e| format!("No se pudo iniciar engine-cli.exe elevado (¿cancelaste el aviso de administrador de Windows?): {e}"))?;
  if status.success() {
    Ok(())
  } else {
    Err(format!("engine-cli.exe {subcommand} terminó con un error (código {:?}).", status.code()))
  }
}

#[derive(serde::Serialize)]
struct SchedulerServiceStatus {
  installed: bool,
  running: bool,
}

/// `{ installed, running }` for the arkode-scheduler Windows service, read
/// straight from the Service Control Manager via the `windows-service` crate.
/// No subprocess — nothing can flash a console window here, which matters
/// because the Dashboard banner polls this every 30 s. Querying service
/// status needs no elevation. Dev has no service; return a benign "not
/// installed" so the UI shows its dev-mode message rather than a scary red
/// banner.
#[tauri::command]
async fn scheduler_service_status() -> Result<SchedulerServiceStatus, String> {
  if cfg!(debug_assertions) {
    return Ok(SchedulerServiceStatus { installed: false, running: false });
  }
  tauri::async_runtime::spawn_blocking(query_scheduler_service_status)
    .await
    .map_err(|e| format!("Error interno consultando el servicio: {e}"))?
}

fn query_scheduler_service_status() -> Result<SchedulerServiceStatus, String> {
  use windows_service::service::{ServiceAccess, ServiceState};
  use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

  let manager = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
    .map_err(|e| format!("No se pudo conectar al administrador de servicios: {e}"))?;
  let service = match manager.open_service("arkode-scheduler", ServiceAccess::QUERY_STATUS) {
    Ok(s) => s,
    // Not found (ERROR_SERVICE_DOES_NOT_EXIST) or otherwise unopenable —
    // treat as "not installed" so the UI offers Reinstalar.
    Err(_) => return Ok(SchedulerServiceStatus { installed: false, running: false }),
  };
  let status = service
    .query_status()
    .map_err(|e| format!("No se pudo consultar el estado del servicio: {e}"))?;
  Ok(SchedulerServiceStatus {
    installed: true,
    running: status.current_state == ServiceState::Running,
  })
}

#[derive(serde::Serialize)]
struct InstallHealth {
  ok: bool,
  problems: Vec<String>,
}

/// Cheap on-startup integrity check for the install directory. A silent
/// auto-update that hit a locked file can leave the install partial (a
/// missing sibling exe, no registry entry) with no error surfaced — this
/// turns that into an obvious, actionable banner instead of a mystery.
/// Only checks files this app controls the layout of; dev returns ok.
#[tauri::command]
fn check_install_health() -> Result<InstallHealth, String> {
  if cfg!(debug_assertions) {
    return Ok(InstallHealth { ok: true, problems: vec![] });
  }
  let exe_dir = std::env::current_exe()
    .ok()
    .and_then(|p| p.parent().map(|d| d.to_path_buf()));
  let Some(dir) = exe_dir else {
    return Ok(InstallHealth { ok: true, problems: vec![] });
  };
  let mut problems = Vec::new();
  let want = [
    ("engine-cli.exe", dir.join("engine-cli.exe")),
    ("el desinstalador (uninstall.exe)", dir.join("uninstall.exe")),
    (
      "el servicio de scheduler (resources\\scheduler\\arkode-scheduler.exe)",
      dir.join("resources").join("scheduler").join("arkode-scheduler.exe"),
    ),
  ];
  for (label, path) in want {
    if !path.exists() {
      problems.push(format!("Falta {label}."));
    }
  }
  Ok(InstallHealth { ok: problems.is_empty(), problems })
}

#[tauri::command]
async fn restart_scheduler_service() -> Result<(), String> {
  run_elevated_engine_cli("scheduler:service-restart").await
}

#[tauri::command]
async fn reinstall_scheduler_service() -> Result<(), String> {
  run_elevated_engine_cli("scheduler:service-reinstall").await
}

/// A tiny UI-only preferences file, separate from engine-core's SQLite
/// database on purpose — this is a per-machine Tauri-shell concern (does the
/// window show on launch), not application data, so it lives under Tauri's
/// own `app_config_dir()` rather than %PROGRAMDATA%\arkode.
#[derive(serde::Serialize, serde::Deserialize, Default)]
struct UiPrefs {
  #[serde(default)]
  start_minimized: bool,
}

fn ui_prefs_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
  app.path().app_config_dir().ok().map(|d| d.join("ui-prefs.json"))
}

fn read_ui_prefs(app: &tauri::AppHandle) -> UiPrefs {
  ui_prefs_path(app)
    .and_then(|p| std::fs::read_to_string(p).ok())
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default()
}

/// Whether "Iniciar minimizado a la bandeja" is on — read directly by
/// `setup()` (see below) to decide whether the main window shows itself on
/// launch, before the frontend has even mounted. Also exposed to the
/// frontend (Configuración) so it can show the toggle's current state.
#[tauri::command]
fn get_start_minimized(app: tauri::AppHandle) -> bool {
  read_ui_prefs(&app).start_minimized
}

#[tauri::command]
fn set_start_minimized(app: tauri::AppHandle, value: bool) -> Result<(), String> {
  let path = ui_prefs_path(&app).ok_or_else(|| "No se pudo resolver la carpeta de configuración.".to_string())?;
  if let Some(parent) = path.parent() {
    std::fs::create_dir_all(parent).map_err(|e| format!("No se pudo crear la carpeta de configuración: {e}"))?;
  }
  let json = serde_json::to_string_pretty(&UiPrefs { start_minimized: value }).map_err(|e| e.to_string())?;
  std::fs::write(path, json).map_err(|e| format!("No se pudo guardar la preferencia: {e}"))
}

/// Updates the tray icon + tooltip to reflect the dashboard's current health,
/// as computed by the frontend (it already knows how to decide "is this row
/// a problem" — see Dashboard.tsx's `isProblemRow`, shared via
/// lib/runStatus.ts). Looked up by id rather than kept in managed state,
/// since Tauri already tracks tray icons by id and this is called
/// infrequently (once per status poll), not perf-sensitive.
#[tauri::command]
fn set_tray_status(app: tauri::AppHandle, has_problems: bool, tooltip: String) -> Result<(), String> {
  let Some(tray) = app.tray_by_id("main") else {
    return Ok(()); // Dev mode / a window not fully set up yet — not an error.
  };
  let icon = if has_problems {
    tauri::include_image!("icons/tray-alert.png")
  } else {
    tauri::include_image!("icons/tray-ok.png")
  };
  tray.set_icon(Some(icon)).map_err(|e| e.to_string())?;
  tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
  Ok(())
}

/// Shows, un-minimizes and focuses the main window — the one action both the
/// tray icon's left click and its "Abrir Arkode" menu item trigger.
fn show_main_window(app: &tauri::AppHandle) {
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
  }
}

/// Pulls the OAuth token `{...}` blob out of `rclone authorize` stdout
/// (with or without rclone's "--->" / "<---" paste markers).
fn extract_rclone_token(stdout: &str) -> Option<String> {
  let between = stdout
    .split_once("--->")
    .and_then(|(_, rest)| rest.split_once("<---").map(|(t, _)| t))
    .unwrap_or(stdout);
  between
    .lines()
    .map(str::trim)
    .find(|t| t.starts_with('{') && t.contains("\"access_token\""))
    .map(str::to_string)
}

/// The local consent URL rclone prints (`http://127.0.0.1:53682/auth?state=…`).
/// rclone emits this on stderr in both modes; with `--auth-no-open-browser`
/// it does not launch a browser, leaving the user to open it wherever they
/// like — as long as it's on this same machine (the callback listener is on
/// 127.0.0.1).
///
/// rclone ALSO prints an unrelated `"http://127.0.0.1:53682/"` in a "Make
/// sure your Redirect URL is set to …" notice — the bare root, which serves
/// the "No code returned" error page. Only the URL carrying the `/auth?`
/// path is the one to open, and a trailing `"` must be trimmed.
fn extract_rclone_auth_url(line: &str) -> Option<String> {
  let start = line.find("http://127.0.0.1:")?;
  let rest = &line[start..];
  let end = rest
    .find(|c: char| c.is_whitespace() || c == '"')
    .unwrap_or(rest.len());
  let url = &rest[..end];
  url.contains("/auth?").then(|| url.to_string())
}

/// Runs the vendored `rclone authorize "drive"`, which drives Google's OAuth
/// consent flow and prints the resulting token blob. Returns that token JSON
/// string; the UI POSTs it to the engine's
/// `/replication-targets/:id/authorize` endpoint. No elevation needed.
///
/// `no_open_browser`:
///  - `false`/absent — rclone opens the system default browser itself
///    (unchanged, proven `.output()` path).
///  - `true` — rclone opens nothing; this streams its stderr, emits the
///    `rclone-auth-url` event with the local consent URL so the UI can show
///    a copyable link (open it in any browser on this PC), then finishes the
///    same way.
#[tauri::command]
async fn rclone_authorize_drive(
  app: tauri::AppHandle,
  no_open_browser: Option<bool>,
  client_id: Option<String>,
  client_secret: Option<String>,
) -> Result<String, String> {
  // `rclone authorize drive [client_id client_secret]`
  let mut auth_args = vec!["authorize".to_string(), "drive".to_string()];
  if let (Some(id), Some(secret)) = (client_id, client_secret) {
    auth_args.push(id);
    auth_args.push(secret);
  }
  let rclone = app
    .path()
    .resolve("resources/rclone/rclone.exe", tauri::path::BaseDirectory::Resource)
    .ok()
    .map(clean_resource_path)
    .filter(|p| std::path::Path::new(p).exists())
    .or_else(|| std::env::var("RCLONE_PATH").ok())
    .unwrap_or_else(|| "rclone".to_string());

  if !no_open_browser.unwrap_or(false) {
    // Unchanged proven path: rclone opens the browser, we just wait for it.
    let output = tauri::async_runtime::spawn_blocking(move || {
      std::process::Command::new(&rclone)
        .args(&auth_args)
        .output()
    })
    .await
    .map_err(|e| format!("no se pudo iniciar rclone: {e}"))?
    .map_err(|e| format!("no se pudo iniciar rclone: {e}"))?;

    if !output.status.success() {
      return Err(format!(
        "rclone authorize terminó con error: {}",
        String::from_utf8_lossy(&output.stderr).trim()
      ));
    }
    return extract_rclone_token(&String::from_utf8_lossy(&output.stdout))
      .ok_or_else(|| "rclone authorize no devolvió un token reconocible.".to_string());
  }

  // Copy-the-link path: no browser is opened; stream stderr to surface the
  // consent URL to the UI, keep reading stdout for the eventual token.
  let app_evt = app.clone();
  let (stdout_str, stderr_str, ok) = tauri::async_runtime::spawn_blocking(move || {
    use std::io::{BufRead, BufReader, Read};
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut child = Command::new(&rclone)
      .args(&auth_args)
      .arg("--auth-no-open-browser")
      .stdout(Stdio::piped())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|e| format!("no se pudo iniciar rclone: {e}"))?;

    // rclone's auth server binds the fixed port 53682 and waits for the
    // callback indefinitely. If the user abandons the dialog, kill it after
    // 5 min so it doesn't sit holding that port and wedge the next attempt.
    let pid = child.id();
    let done = Arc::new(AtomicBool::new(false));
    let done_wd = done.clone();
    std::thread::spawn(move || {
      for _ in 0..300 {
        std::thread::sleep(std::time::Duration::from_secs(1));
        if done_wd.load(Ordering::Relaxed) {
          return;
        }
      }
      let _ = Command::new("taskkill")
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    });

    let stderr = child.stderr.take().expect("piped stderr");
    let stderr_handle = std::thread::spawn(move || {
      let mut collected = String::new();
      let mut emitted = false;
      for line in BufReader::new(stderr).lines().map_while(Result::ok) {
        if !emitted {
          if let Some(url) = extract_rclone_auth_url(&line) {
            let _ = app_evt.emit("rclone-auth-url", url);
            emitted = true;
          }
        }
        collected.push_str(&line);
        collected.push('\n');
      }
      collected
    });

    let mut stdout_str = String::new();
    if let Some(mut out) = child.stdout.take() {
      let _ = out.read_to_string(&mut stdout_str);
    }
    let status = child.wait().map_err(|e| format!("rclone falló: {e}"))?;
    done.store(true, Ordering::Relaxed);
    let stderr_str = stderr_handle.join().unwrap_or_default();
    Ok::<_, String>((stdout_str, stderr_str, status.success()))
  })
  .await
  .map_err(|e| format!("no se pudo iniciar rclone: {e}"))??;

  if !ok {
    return Err(format!("rclone authorize terminó con error: {}", stderr_str.trim()));
  }
  extract_rclone_token(&stdout_str)
    .ok_or_else(|| "rclone authorize no devolvió un token reconocible.".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // Debug (`tauri dev`) never spawns its own sidecar (see the setup() branch
  // below), so there's no PORT= line to ever parse there -- pre-seed the
  // conventional 4287 so get_api_port resolves immediately instead of
  // waiting 15s for a port that dev mode was never going to report.
  let (api_port_tx, _api_port_rx) = tokio::sync::watch::channel(if cfg!(debug_assertions) { Some(4287) } else { None });

  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      get_api_port,
      register_task_schedule,
      unregister_task_schedule,
      register_file_task_schedule,
      unregister_file_task_schedule,
      scheduler_service_status,
      restart_scheduler_service,
      reinstall_scheduler_service,
      rclone_authorize_drive,
      check_install_health,
      get_start_minimized,
      set_start_minimized,
      set_tray_status
    ])
    // Must be the first plugin registered — it needs to intercept the app
    // launch before anything else runs. A second launch attempt is
    // redirected here instead of opening a second window: focus the
    // existing one instead of leaving the user staring at a launch that
    // silently did nothing.
    .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
      show_main_window(app);
    }))
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_shell::init())
    // Off by default (see the plugin's own default state) — this only
    // changes Windows' startup behavior when the user explicitly opts in
    // via the toggle in Configuración; nothing here enables it silently.
    .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    // Remembers window position/size/maximized state across launches (a
    // real gap otherwise: Tauri doesn't do this on its own, and this app
    // never built its own version). Deliberately excludes StateFlags::VISIBLE
    // (and DECORATIONS/FULLSCREEN, neither used here) -- visibility is
    // owned entirely by the "Iniciar minimizado a la bandeja" preference
    // (see setup() below) and the tray's hide-to-close behavior; letting
    // this plugin also decide show/hide on launch would fight that single
    // source of truth, especially on a bare first run with no saved state
    // yet, where it defaults to force-showing the window.
    .plugin(
      tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
        .build(),
    )
    .manage(EngineProcess(Mutex::new(None)))
    .manage(ApiPort(api_port_tx))
    .setup(|app| {
      // Tray icon: a left click or "Abrir Arkode" shows the window, "Salir"
      // is the one real way to quit (see the window-close intercept below —
      // closing the window no longer quits the app, only hides it). Built
      // unconditionally (dev included) so the dev workflow exercises the
      // same tray code path as a real install, not a separate untested one.
      let open_item = MenuItem::with_id(app, "open", "Abrir Arkode", true, None::<&str>)?;
      let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
      let separator = PredefinedMenuItem::separator(app)?;
      let tray_menu = Menu::with_items(app, &[&open_item, &separator, &quit_item])?;
      TrayIconBuilder::with_id("main")
        .icon(tauri::include_image!("icons/tray-ok.png"))
        .tooltip("arkode — verificando estado…")
        .menu(&tray_menu)
        // Windows convention: right-click shows the menu (the default), left
        // click opens the app instead of also showing the menu.
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
          "open" => show_main_window(app),
          "quit" => app.exit(0),
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::Click { button: MouseButton::Left, .. } = event {
            show_main_window(tray.app_handle());
          }
        })
        .build(app)?;

      // Closing the main window (the custom titlebar's × button, or
      // Alt+F4 — both route through the same CloseRequested event, see
      // Window::close's own doc comment) no longer quits arkode: it hides to
      // the tray instead, same as Slack/Discord/etc. The only way to
      // actually quit is the tray menu's "Salir" (app.exit(0) above), which
      // never goes through this handler at all — it triggers RunEvent::Exit
      // directly, so the sidecar-kill logic in .run()'s RunEvent::ExitRequested
      // arm below still fires normally on a real quit.
      if let Some(window) = app.get_webview_window("main") {
        let window_to_hide = window.clone();
        window.on_window_event(move |event| {
          if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_to_hide.hide();
          }
        });
      }

      // The window starts invisible (tauri.conf.json's "visible": false) so
      // there's no show-then-hide flash — show it now unless "Iniciar
      // minimizado a la bandeja" is on. This applies to every launch (manual
      // or via Windows autostart), matching the toggle's own description in
      // Configuración, not just the autostart path.
      if !read_ui_prefs(&app.handle()).start_minimized {
        show_main_window(&app.handle());
      }

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      } else {
        // Production only: the documented dev workflow (see CLAUDE.md's "UI"
        // section) starts `engine-cli serve` by hand against the same port —
        // spawning our own copy here too would just fight it for the port.
        // A real install has no such process, so the app owns starting (and,
        // on exit below, stopping) its own backend.
        //
        // PG_DUMP_PATH/PG_RESTORE_PATH/PSQL_PATH point at the Postgres client
        // tools vendored under resources/pgsql/bin/ (see prepare-pg-tools.mjs
        // and CLAUDE.md's "Packaging" section) — engine-core already reads
        // these exact env vars as its default tool paths, so no engine-core
        // code needed to change for a real install to have them "just work"
        // without the dev-time env vars being set by hand. The MariaDB
        // dumper + client (resources/mariadb/, prepare-mariadb-tools.mjs) get
        // the same treatment below via MARIADB_DUMP_PATH/MYSQL_CLI_PATH;
        // Oracle's own mysqldump/mysql stay unbundled (arkode ships one
        // family).
        let resolve_pg_tool = |name: &str| {
          app
            .path()
            .resolve(format!("resources/pgsql/bin/{name}"), tauri::path::BaseDirectory::Resource)
            .map(clean_resource_path)
            .unwrap_or_else(|_| panic!("failed to resolve vendored {name} path"))
        };

        // Vendored by prepare-restic.mjs (see that script + CLAUDE.md's
        // file-backup "Packaging" notes) — restic.exe is BSD-2-Clause, a
        // single static binary, so this needs no per-file exclusion list
        // the way pgsql's DLL vendoring does. engine-core already reads
        // RESTIC_PATH as its default restic binary location (see
        // fileBackup/restic/resticClient.ts), so no engine-core code needed
        // to change for this to "just work."
        let resolve_restic_tool = |name: &str| {
          app
            .path()
            .resolve(format!("resources/restic/{name}"), tauri::path::BaseDirectory::Resource)
            .map(clean_resource_path)
            .unwrap_or_else(|_| panic!("failed to resolve vendored {name} path"))
        };

        // MariaDB's dumper + client, GPLv2 (see LICENSES/NOTICE.md). Bundled
        // as the zero-config tooling for BOTH direct_dump engines: a `mysql`
        // task falls back to mariadb-dump when no real mysqldump is
        // configured (see directDumpExecutor.ts), and the connection tester
        // uses mariadb.exe when MYSQL_CLI_PATH is unset. engine-core's
        // toolPaths.ts already resolves these relative to engine-cli.exe, so
        // these env vars are belt-and-suspenders / explicitness, matching
        // the pg + restic entries.
        let resolve_mariadb_tool = |name: &str| {
          app
            .path()
            .resolve(format!("resources/mariadb/{name}"), tauri::path::BaseDirectory::Resource)
            .map(clean_resource_path)
            .unwrap_or_else(|_| panic!("failed to resolve vendored {name} path"))
        };

        // rclone.exe (MIT, single static binary) -- vendored by
        // prepare-rclone.mjs. Powers off-site replication of backups to
        // Google Drive; engine-core reads RCLONE_PATH as its default (see
        // replication/rcloneClient.ts + toolPaths.ts), so this is
        // belt-and-suspenders like the pg/restic/mariadb entries.
        let resolve_rclone_tool = |name: &str| {
          app
            .path()
            .resolve(format!("resources/rclone/{name}"), tauri::path::BaseDirectory::Resource)
            .map(clean_resource_path)
            .unwrap_or_else(|_| panic!("failed to resolve vendored {name} path"))
        };

        let (mut rx, child) = app
          .shell()
          .sidecar("engine-cli")
          .expect("failed to resolve the engine-cli sidecar binary")
          .args(["serve", "--port", "4287"])
          .envs([
            ("PG_DUMP_PATH", resolve_pg_tool("pg_dump.exe")),
            ("PG_RESTORE_PATH", resolve_pg_tool("pg_restore.exe")),
            ("PSQL_PATH", resolve_pg_tool("psql.exe")),
            ("RESTIC_PATH", resolve_restic_tool("restic.exe")),
            ("MARIADB_DUMP_PATH", resolve_mariadb_tool("mariadb-dump.exe")),
            ("MYSQL_CLI_PATH", resolve_mariadb_tool("mariadb.exe")),
            ("RCLONE_PATH", resolve_rclone_tool("rclone.exe")),
          ])
          .spawn()
          .expect("failed to spawn the engine-cli sidecar");
        *app.state::<EngineProcess>().0.lock().unwrap() = Some(child);

        // Without this, the sidecar's own stdout/stderr (e.g. the "Port 4287
        // is already in use" message engine-cli's `serve` command now logs
        // instead of crashing unhandled) went nowhere in a real install --
        // there's no visible terminal here like there is in the dev
        // workflow, so a startup failure was completely silent with no
        // diagnostic trail anywhere, not even a log file. Appended to
        // sidecar.log under the same app-data logs directory the rest of
        // the app already uses, so there's one place to check. This same
        // stream is also how the app learns the sidecar's *actual* port
        // (see engine-cli's `serve` -- it falls back off 4287 on a
        // conflict and prints `PORT=<n>` on its own line either way).
        let api_port_tx = app.state::<ApiPort>().0.clone();
        tauri::async_runtime::spawn(async move {
          let log_path = logs_dir().join("sidecar.log");
          if let Some(parent) = log_path.parent() {
            let _ = std::fs::create_dir_all(parent);
          }
          while let Some(event) = rx.recv().await {
            let line = match event {
              CommandEvent::Stdout(bytes) => {
                let text = String::from_utf8_lossy(&bytes);
                if let Some(port_str) = text.trim().strip_prefix("PORT=") {
                  if let Ok(port) = port_str.parse::<u16>() {
                    let _ = api_port_tx.send(Some(port));
                  }
                }
                Some(format!("[stdout] {text}"))
              }
              CommandEvent::Stderr(bytes) => Some(format!("[stderr] {}", String::from_utf8_lossy(&bytes))),
              CommandEvent::Error(err) => Some(format!("[error] {err}")),
              CommandEvent::Terminated(payload) => Some(format!("[terminated] code={:?} signal={:?}", payload.code, payload.signal)),
              _ => None,
            };
            if let Some(line) = line {
              if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&log_path) {
                let _ = writeln!(file, "{}", line.trim_end());
              }
            }
          }
        });
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|app_handle, event| {
      if let RunEvent::ExitRequested { .. } = event {
        if let Some(child) = app_handle.state::<EngineProcess>().0.lock().unwrap().take() {
          let _ = child.kill();
        }
      }
    });
}
