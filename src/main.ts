import "./style.css";
import {
  boundaryDelay,
  clockText,
  countdownText,
  dateText,
  dayKey,
} from "./clock";
import {
  advance,
  applySettings,
  initialState,
  pause,
  reset,
  resolveRecovery,
  restore,
  start,
  type Settings,
  type State,
} from "./timer";
import { load, save } from "./storage";
import { createChimes } from "./sound";
import { offsetView, parseReport, type OffsetReport } from "./offset";
import {
  backupStatus,
  calendar,
  dayLabel,
  durationText,
  exportFileName,
  exportText,
  mergeRecords,
  parseImport,
  sessions,
  streak,
  total,
} from "./records";
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const sample = () => ({ wall: Date.now(), mono: performance.now() });
let state = initialState(sample());
let writable = false,
  storageFailed = false,
  loadFailed = false,
  lastSave = 0;
let timerHandle: ReturnType<typeof setTimeout>,
  hideHandle: ReturnType<typeof setTimeout>;
const chimes = createChimes((message) => showNotice(message));
let resetId = "";
let historySignature = "";
let nextClockAt = 0;
const settings = $<HTMLDialogElement>("#settings");
const recovery = $<HTMLDialogElement>("#recovery");
const resetDialog = $<HTMLDialogElement>("#reset-dialog");
const recordsDialog = $<HTMLDialogElement>("#records");
let selectedDay = "";
const form = $<HTMLFormElement>("#settings-form");
const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string) =>
  form.elements.namedItem(name) as T;
function showNotice(message: string) {
  $("#notice-text").textContent = message;
  $("#notice").hidden = false;
  reveal();
}
function reportStorage(message: string) {
  $("#storage-message").textContent = message;
  $("#storage-banner").hidden = false;
  render();
}
function persist(next: State): boolean {
  try {
    save(localStorage, next);
    state = next;
    lastSave = performance.now();
    return true;
  } catch {
    storageFailed = true;
    reportStorage(
      "저장하지 못했습니다. 타이머와 기록 확정을 멈췄습니다. 저장 공간·브라우저 설정을 확인한 뒤 다시 시도해 주세요.",
    );
    return false;
  }
}
function commit(next: State) {
  if (!writable || storageFailed) return;
  const previous = state;
  if (persist(next)) {
    afterTransition(previous);
    render();
    scheduleTick();
  }
}
function afterTransition(previous: State) {
  const messages: string[] = [];
  // A completed focus (not an import) that fills today's goal is announced once.
  const today = dayKey(Date.now());
  const goal = state.settings.goal * state.settings.focusMinutes;
  if (
    previous.timer.id !== state.timer.id &&
    total(previous.records[today] ?? []) < goal &&
    total(state.records[today] ?? []) >= goal
  )
    messages.push(`오늘 목표 ${durationText(goal)}을 채웠습니다.`);
  if (
    previous.timer.id !== state.timer.id &&
    previous.timer.status === "running" &&
    previous.records !== state.records &&
    (state.timer.status === "ready" ||
      state.timer.status === "running" ||
      state.timer.status === "paused")
  ) {
    const automatic = state.timer.status === "running";
    messages.push(
      state.timer.phase === "break"
        ? automatic
          ? "집중을 마쳤습니다. 휴식 중입니다."
          : "집중을 마쳤습니다. 준비되면 휴식을 시작하세요."
        : automatic
          ? "휴식을 마쳤습니다. 다음 집중 중입니다."
          : "휴식을 마쳤습니다. 준비되면 다음 집중을 시작하세요.",
    );
    // If a delayed callback crossed multiple boundaries, play only the latest chime.
    if (state.settings.sound)
      void chimes.play(state.timer.phase === "break" ? "focus" : "break");
  }
  if (messages.length) showNotice(messages.join(" "));
}
function tick() {
  const now = sample();
  if (writable && !storageFailed) {
    const next = advance(state, now);
    const transition =
      next.timer.id !== state.timer.id ||
      next.timer.status !== state.timer.status;
    if (transition || performance.now() - lastSave >= 15000) {
      const previous = state;
      if (persist(next)) afterTransition(previous);
    } else state = next;
  }
  render(now.wall);
  scheduleTick();
}
function scheduleTick() {
  clearTimeout(timerHandle);
  // Keep one timeout, but give the clock and countdown their own boundaries.
  // Keep deadlines from the rendered sample so work crossing a boundary
  // catches up immediately instead of skipping that second.
  const now = sample(),
    t = state.timer;
  let delay = Math.min(boundaryDelay(now.wall), nextClockAt - now.wall);
  if (writable && !storageFailed && t.status === "running") {
    const elapsed = t.elapsedMs + (now.mono - t.anchor.mono);
    delay = Math.min(
      delay,
      t.elapsedMs + boundaryDelay(t.elapsedMs) - elapsed,
      t.durationMs - elapsed,
    );
  }
  timerHandle = setTimeout(tick, Math.max(1, delay));
}
function render(now = Date.now()) {
  nextClockAt = now + boundaryDelay(now);
  const t = state.timer,
    s = state.settings;
  document.body.dataset.theme = s.theme;
  $('meta[name="theme-color"]').setAttribute(
    "content",
    s.theme === "dark" ? "#121411" : "#f3f2eb",
  );
  const clock = $<HTMLTimeElement>("#clock");
  clock.textContent = clockText(now, s.seconds);
  clock.dateTime = new Date(now).toISOString();
  clock.classList.toggle("no-seconds", !s.seconds);
  $("#date").textContent = dateText(now);
  $("#footer-clock").textContent = `${clockText(now, s.seconds)} · 서울`;
  const remaining = t.durationMs - t.elapsedMs;
  $("#countdown").textContent = countdownText(remaining);
  const phase = t.phase === "focus" ? "집중" : "휴식";
  $("#phase").textContent = phase;
  $("#timer-status").textContent = {
    ready: "시작 전",
    running: "진행 중",
    paused: "일시정지",
    recovery: "시간 확인 필요",
  }[t.status];
  $("#toggle-timer").textContent =
    t.status === "running"
      ? "일시정지"
      : t.status === "paused"
        ? "재개"
        : t.status === "recovery"
          ? "시간 확인"
          : `${phase} 시작`;
  const progress = Math.min(100, (t.elapsedMs / t.durationMs) * 100);
  $("#progress-fill").style.width = `${progress}%`;
  $(".progress-track").setAttribute(
    "aria-valuenow",
    String(Math.round(progress)),
  );
  const rows = state.records[dayKey(now)] ?? [];
  $("#today-count").textContent = String(rows.length);
  $("#goal").textContent = String(s.goal);
  $("#today-minutes").textContent = String(
    rows.reduce((sum, row) => sum + row.minutes, 0),
  );
  $("#goal-minutes").textContent = String(s.goal * s.focusMinutes);
  const signature = Object.entries(state.records)
    .map(([d, r]) => `${d}:${r.length}`)
    .join("|");
  if (signature !== historySignature) {
    historySignature = signature;
    const fragment = document.createDocumentFragment();
    for (const [day, records] of Object.entries(state.records).sort(
      ([a], [b]) => b.localeCompare(a),
    )) {
      const row = document.createElement("div");
      row.className = "history-row";
      const date = document.createElement("span");
      date.textContent = day;
      const total = document.createElement("span");
      total.textContent = `${records.length}회 · ${records.reduce((sum, r) => sum + r.minutes, 0)}분`;
      row.append(date, total);
      fragment.append(row);
    }
    $("#history-rows").replaceChildren(fragment);
    if (recordsDialog.open) renderRecords();
  }
  const disabled = !writable || storageFailed;
  for (const id of [
    "#records-open",
    "#records-import",
    "#records-export",
    "#settings-open",
    "#toggle-timer",
    "#reset-timer",
  ])
    $<HTMLButtonElement>(id).disabled = disabled;
  syncWakeLock();
  const backupDue =
    !disabled && backupStatus(state.lastExportAt, now, hasRecords()).due;
  $("#records-open").classList.toggle("due", backupDue);
  $("#records-open").setAttribute(
    "aria-label",
    backupDue ? "공부 기록 열기 (백업 필요)" : "공부 기록 열기",
  );
  if (t.status === "recovery" && writable && !storageFailed && !recovery.open) {
    settings.close();
    resetDialog.close();
    recordsDialog.close();
    $("#recovery-reason").textContent = recoveryReasons[t.recovery!.reason];
    $("#recovery-times").textContent =
      `확인된 시간 ${countdownText(t.elapsedMs)} · 포함 시 ${countdownText(t.recovery!.candidateMs)}`;
    recovery.showModal();
    reveal();
  }
}
const recoveryReasons: Record<
  NonNullable<State["timer"]["recovery"]>["reason"],
  string
> = {
  reload: "앱을 다시 열었습니다. 마지막 저장 이후에도 집중하셨나요?",
  storage:
    "저장하지 못한 동안 타이머를 멈춰 두었습니다. 그 시간에도 집중하셨나요?",
  clock:
    "시스템 시각 변경 또는 잠자기 흔적이 있습니다. 이 시간에도 집중하셨나요?",
  gap: "긴 실행 공백이 감지되었습니다. 이 시간에도 집중하셨나요?",
};
function reveal() {
  document.body.classList.remove("controls-hidden");
  clearTimeout(hideHandle);
  hideHandle = setTimeout(() => {
    if (
      !document.querySelector("dialog[open]") &&
      !document.querySelector(":focus-visible") &&
      $("#storage-banner").hidden
    )
      document.body.classList.add("controls-hidden");
  }, 4000);
}
function prepareAudio() {
  if (state.settings.sound) void chimes.prepare();
}
function toggleTimer() {
  if (!writable || storageFailed) return;
  prepareAudio();
  $("#notice").hidden = true;
  const now = sample();
  commit(
    state.timer.status === "running" ? pause(state, now) : start(state, now),
  );
}
function requestReset() {
  if (!writable || storageFailed) return;
  if (state.timer.status === "ready") return;
  if (state.timer.status === "recovery") {
    render();
    return;
  }
  resetId = state.timer.id;
  resetDialog.showModal();
  reveal();
}
function openSettings() {
  if (!writable || storageFailed || recovery.open) return;
  for (const name of ["focusMinutes", "breakMinutes", "goal", "theme"] as const)
    field(name).value = String(state.settings[name]);
  for (const name of ["seconds", "sound", "autoCycle"] as const)
    field<HTMLInputElement>(name).checked = state.settings[name];
  updateGoal();
  settings.showModal();
  reveal();
}
// Keep the screen on while a timer runs in a visible window. The browser
// drops the lock when the window is hidden; it is asked for again on return.
let wakeLock: WakeLockSentinel | null = null,
  wakePending = false,
  wakeRetryAt = 0;
function syncWakeLock() {
  const wanted =
    writable &&
    !storageFailed &&
    state.timer.status === "running" &&
    !document.hidden;
  if (!wanted) {
    const lock = wakeLock;
    wakeLock = null;
    void lock?.release().catch(() => {});
    return;
  }
  if (wakeLock || wakePending || !("wakeLock" in navigator)) return;
  if (performance.now() < wakeRetryAt) return;
  wakePending = true;
  navigator.wakeLock
    .request("screen")
    .then((lock) => {
      wakeLock = lock;
      lock.addEventListener("release", () => {
        if (wakeLock === lock) wakeLock = null;
      });
    })
    // Refused (unsupported page state or power settings): try again later.
    .catch(() => (wakeRetryAt = performance.now() + 60_000))
    .finally(() => {
      wakePending = false;
      syncWakeLock();
    });
}
const hasRecords = () =>
  Object.values(state.records).some((rows) => rows.length > 0);
function renderRecords() {
  const now = Date.now();
  const today = dayKey(now);
  const records = state.records;
  const goal = state.settings.goal * state.settings.focusMinutes;
  const cells = calendar(records, today, goal);
  const active = cells.filter((cell) => cell.count > 0);
  $("#records-total").textContent = durationText(
    active.reduce((sum, c) => sum + c.minutes, 0),
  );
  $("#records-days").textContent = `${active.length}일`;
  $("#records-goal-days").textContent =
    `${cells.filter((cell) => cell.level === 4).length}일`;
  $("#records-streak").textContent = `${streak(records, today)}일`;
  const backup = backupStatus(state.lastExportAt, now, hasRecords());
  $("#records-backup").textContent = backup.text;
  $("#records-backup").classList.toggle("due", backup.due);
  const grid = document.createDocumentFragment();
  for (const cell of cells) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.day = cell.day;
    button.dataset.level = String(cell.level);
    if (cell.future) {
      button.dataset.future = "";
      button.tabIndex = -1;
      button.setAttribute("aria-hidden", "true");
    }
    button.setAttribute("aria-pressed", String(cell.day === selectedDay));
    button.title = `${dayLabel(cell.day)} · ${cell.count}회 · ${durationText(cell.minutes)}`;
    button.setAttribute("aria-label", button.title);
    grid.append(button);
  }
  $("#records-grid").replaceChildren(grid);
  const rows = records[selectedDay] ?? [];
  $("#records-day-title").textContent = rows.length
    ? `${dayLabel(selectedDay)} · ${rows.length}회 · ${durationText(total(rows))}`
    : dayLabel(selectedDay);
  const list = document.createDocumentFragment();
  for (const session of sessions(rows)) {
    const item = document.createElement("li");
    const time = document.createElement("span");
    time.textContent = `${session.time} 완료`;
    const minutes = document.createElement("span");
    minutes.textContent = durationText(session.minutes);
    item.append(time, minutes);
    list.append(item);
  }
  if (!rows.length) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "이 날은 완료한 집중이 없습니다.";
    list.append(item);
  }
  $("#records-day").replaceChildren(list);
}
function openRecords() {
  if (!writable || storageFailed || recovery.open) return;
  selectedDay = dayKey(Date.now());
  $("#records-status").textContent = "";
  renderRecords();
  recordsDialog.showModal();
  reveal();
}
function exportRecords() {
  const now = Date.now();
  const url = URL.createObjectURL(
    new Blob([exportText(state.records, now)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFileName(now);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  commit({ ...advance(state, sample()), lastExportAt: now });
  renderRecords();
  const count = Object.values(state.records).reduce(
    (sum, rows) => sum + rows.length,
    0,
  );
  $("#records-status").textContent =
    `${link.download} 파일로 기록 ${count}회를 내보냈습니다. 다운로드 폴더를 확인하세요.`;
}
async function importRecords(file: File) {
  const status = $("#records-status");
  let incoming;
  try {
    incoming = parseImport(await file.text());
  } catch (error) {
    status.textContent = `가져오지 못했습니다. ${(error as Error).message} 기존 기록은 그대로입니다.`;
    return;
  }
  if (!writable || storageFailed) return;
  const base = advance(state, sample());
  const merged = mergeRecords(base.records, incoming);
  const skipped = merged.skipped
    ? ` 이미 있는 ${merged.skipped}회는 건너뛰었습니다.`
    : "";
  if (merged.added === 0) {
    status.textContent = `새로 더할 기록이 없습니다.${skipped}`;
    return;
  }
  commit({ ...base, records: merged.records });
  status.textContent =
    state.records === merged.records
      ? `기록 ${merged.added}회(${durationText(merged.minutes)})를 가져왔습니다.${skipped}`
      : "저장하지 못해 가져오지 않았습니다. 기존 기록은 그대로입니다.";
  renderRecords();
}
function updateGoal() {
  $("#settings-goal").textContent =
    `목표 집중시간 ${Number(field("focusMinutes").value) * Number(field("goal").value)}분 / 일`;
}
async function fullscreen() {
  reveal();
  if (!document.fullscreenEnabled) {
    showNotice(
      "이 환경에서는 웹 전체화면을 사용할 수 없습니다. macOS 창의 초록색 버튼 또는 ⌃⌘F를 사용하세요.",
    );
    return;
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    showNotice(
      "전체화면 요청을 완료하지 못했습니다. 버튼을 다시 누르거나 macOS 창의 초록색 버튼을 사용하세요.",
    );
  }
}
$("#toggle-timer").addEventListener("click", toggleTimer);
$("#reset-timer").addEventListener("click", requestReset);
$("#reset-cancel").addEventListener("click", () => resetDialog.close());
$("#reset-confirm").addEventListener("click", () => {
  resetDialog.close();
  if (resetId === state.timer.id) commit(reset(state, sample()));
});
$("#settings-open").addEventListener("click", openSettings);
$("#records-open").addEventListener("click", openRecords);
$("#history-more").addEventListener("click", openRecords);
$("#records-close").addEventListener("click", () => recordsDialog.close());
$("#records-grid").addEventListener("click", (event) => {
  const day = (event.target as HTMLElement).closest<HTMLElement>(
    "button[data-day]",
  )?.dataset.day;
  if (!day || day > dayKey(Date.now())) return;
  selectedDay = day;
  renderRecords();
  $<HTMLButtonElement>(`#records-grid button[data-day="${day}"]`).focus();
});
$("#records-export").addEventListener("click", exportRecords);
$("#records-import").addEventListener("click", () =>
  $("#records-file").click(),
);
$<HTMLInputElement>("#records-file").addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) void importRecords(file);
});
$("#settings-close").addEventListener("click", () => settings.close());
$("#fullscreen").addEventListener("click", () => void fullscreen());
$("#notice-close").addEventListener("click", () => {
  $("#notice").hidden = true;
});
form.addEventListener("input", updateGoal);
for (const phase of ["focus", "break"] as const) {
  $("#preview-" + phase).addEventListener("click", () => {
    void chimes.play(phase);
  });
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const next: Settings = {
    focusMinutes: Number(field("focusMinutes").value),
    breakMinutes: Number(field("breakMinutes").value),
    goal: Number(field("goal").value),
    theme: field("theme").value as Settings["theme"],
    seconds: field<HTMLInputElement>("seconds").checked,
    sound: field<HTMLInputElement>("sound").checked,
    autoCycle: field<HTMLInputElement>("autoCycle").checked,
  };
  commit(applySettings(advance(state, sample()), next));
  settings.close();
  prepareAudio();
});
for (const [id, include] of [
  ["#recovery-include", true],
  ["#recovery-exclude", false],
] as const) {
  $(id).addEventListener("click", () => {
    const next = resolveRecovery(state, include, sample());
    recovery.close();
    commit(next);
  });
}
recovery.addEventListener("cancel", (event) => event.preventDefault());
$("#storage-retry").addEventListener("click", () => {
  if (loadFailed || !writable) {
    location.reload();
    return;
  }
  // Time since the failed save is unconfirmed; ask about it like a reopen.
  const next = restore(state, sample(), "storage");
  storageFailed = false;
  if (persist(next)) {
    $("#storage-banner").hidden = true;
    render();
  }
});
document.addEventListener("fullscreenchange", () => {
  const active = !!document.fullscreenElement;
  $("#fullscreen").setAttribute(
    "aria-label",
    active ? "전체화면 해제" : "전체화면 진입",
  );
  reveal();
  tick();
});
document.addEventListener("keydown", (event) => {
  reveal();
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.repeat ||
    event.isComposing
  )
    return;
  const target = event.target as HTMLElement;
  if (target.closest("input,textarea,select") || target.isContentEditable)
    return;
  if (document.querySelector("dialog[open]")) return;
  // Preserve native Space activation on focused buttons and links.
  if (event.code === "Space" && target.closest("button,a,summary")) return;
  // code identifies the physical key even when key contains a Hangul jamo.
  // isComposing above guards actual composition, not the selected input source.
  switch (event.code) {
    case "Space":
      event.preventDefault();
      toggleTimer();
      break;
    case "KeyF":
      event.preventDefault();
      void fullscreen();
      break;
    case "KeyS":
      event.preventDefault();
      openSettings();
      break;
    case "KeyH":
      event.preventDefault();
      openRecords();
      break;
    case "KeyR":
      event.preventDefault();
      requestReset();
      break;
  }
});
for (const event of ["pointermove", "pointerdown", "focusin", "touchstart"])
  document.addEventListener(event, reveal, { passive: true });
function checkpoint() {
  if (writable && !storageFailed) {
    const next = advance(state, sample());
    const previous = state;
    if (persist(next)) afterTransition(previous);
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) checkpoint();
  else {
    wakeRetryAt = 0;
    tick();
    reveal();
  }
  syncWakeLock();
});
window.addEventListener("focus", () => {
  tick();
  reveal();
});
window.addEventListener("pageshow", () => tick());
window.addEventListener("pagehide", checkpoint);
// The local server measures the macOS clock with sntp; shown, never applied.
let offsetWarned = false;
async function refreshOffset() {
  // A hidden window does not ask; the server then measures nothing.
  if (document.hidden) return;
  const element = $("#clock-offset");
  let report: OffsetReport | null = null;
  try {
    // The server may run sntp (up to 15 s) before answering.
    const res = await fetch("./clock-offset", {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    // Servers without the monitor (dev/preview) have nothing to report.
    if (!res.headers.get("content-type")?.includes("application/json")) {
      element.hidden = true;
      return;
    }
    report = parseReport(await res.json());
  } catch {}
  const view = offsetView(report, Date.now());
  element.textContent = view.text;
  element.title = view.title;
  element.classList.toggle("warn", view.warn);
  element.hidden = false;
  if (view.warn && !offsetWarned)
    showNotice(
      `시스템 시계가 ${view.text}입니다. macOS 시스템 설정 → 일반 → 날짜 및 시간에서 자동 설정을 확인하세요.`,
    );
  offsetWarned = view.warn;
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refreshOffset();
});
setInterval(() => void refreshOffset(), 5 * 60_000);
void refreshOffset();
async function boot() {
  if (!navigator.locks) {
    reportStorage(
      "이 브라우저에는 안전한 단일 창 저장 기능이 없습니다. 최신 Safari에서 열어 주세요. 시간 표시만 가능하며 타이머 조작은 잠겨 있습니다.",
    );
    return;
  }
  await navigator.locks.request(
    "sol-clock-writer",
    { ifAvailable: true },
    async (lock) => {
      if (!lock) {
        reportStorage(
          "다른 창에서 Sol이 실행 중입니다. 그 창을 닫은 뒤 다시 시도해 주세요.",
        );
        return;
      }
      try {
        state = restore(load(localStorage, sample()), sample());
        writable = true;
        persist(state);
        render();
        tick();
        reveal();
      } catch {
        loadFailed = true;
        writable = false;
        reportStorage(
          "저장 데이터를 읽을 수 없습니다. 기존 데이터는 덮어쓰지 않았습니다. 브라우저 저장소를 확인해 주세요.",
        );
      }
      // The browser releases this origin-wide lock when the document is destroyed.
      await new Promise<void>(() => {});
    },
  );
}
render();
tick();
void boot();
reveal();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
    })
    .then(async (registration) => {
      if (!registration.active) {
        await new Promise<void>((resolve) => {
          const worker = registration.installing ?? registration.waiting;
          if (!worker) {
            resolve();
            return;
          }
          worker.addEventListener("statechange", () => {
            if (worker.state === "activated") resolve();
          });
        });
      }
      $("#offline-status").textContent = "오프라인 준비됨";
    })
    .catch(() => {
      $("#offline-status").textContent = "오프라인 준비 실패 · 온라인 사용 중";
    });
} else
  $("#offline-status").textContent = import.meta.env.DEV
    ? "개발 모드 · 오프라인 제외"
    : "오프라인 미지원";
