import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { repo } from "../db";
import { beep, notify, vibrate } from "./alerts";
import * as T from "./timer";

const KEY = "gc_timer";
const PRESET_ID = "rest-recent";

/** How long after a rest ended (while the app was closed) reopening it still says "rest over". */
const FINISHED_RECENT_MS = 10 * 60 * 1000;

/** The saved countdown, and whether it ran out while the app was closed (recently enough to still say so). */
const load = (): { state: T.TimerState; endedRecently: boolean } => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as T.TimerState | null;
    if (!s || typeof s.totalSec !== "number") return { state: T.idle, endedRecently: false };
    const now = Date.now();
    if (T.remainingMs(s, now) > 0) return { state: s, endedRecently: false };
    // A running countdown that reached zero unseen: start as ready, with the "rest over" message if it was recent.
    return { state: T.idle, endedRecently: s.endsAt !== null && !s.alerted && now - s.endsAt < FINISHED_RECENT_MS };
  } catch { return { state: T.idle, endedRecently: false }; }
};

export interface RestTimer {
  state: T.TimerState;
  now: number;
  remaining: number;
  active: boolean;
  paused: boolean;
  progress: number;
  /** True after a countdown finished, until the next rest starts, is skipped or the message is dismissed. */
  finished: boolean;
  dismiss: () => void;
  recent: number[];
  start: (sec: number) => void;
  pause: () => void;
  resume: () => void;
  adjust: (deltaSec: number) => void;
  skip: () => void;
  addRecent: (sec: number) => void;
  dropRecent: (sec: number) => void;
}

export function useRestTimer(alertText: { title: string; body: string }): RestTimer {
  const { settings } = useApp();
  const [initial] = useState(load);
  const [state, setState] = useState<T.TimerState>(initial.state);
  const [now, setNow] = useState(() => Date.now());
  const [finished, setFinished] = useState(initial.endedRecently);
  const [recent, setRecent] = useState<number[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const textRef = useRef(alertText);
  textRef.current = alertText;
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => { void repo.get("timerPresets", PRESET_ID).then(r => r && setRecent((r.times as number[]) ?? [])); }, []);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }, [state]);

  /** Ends the countdown if it is due. Safe to call any time; alerts once. Side effects stay outside state updaters. */
  const fire = useCallback(() => {
    const s = stateRef.current;
    if (!T.shouldAlert(s, Date.now())) return;
    stateRef.current = T.idle; // a second call before the re-render must not alert twice
    const st = settingsRef.current;
    if (st.restSound) beep();
    if (st.restVibrate) vibrate();
    if (st.restNotify && document.hidden) void notify(textRef.current.title, textRef.current.body);
    // Done: back to "ready" instead of sitting at 0:00; the "rest over" message stays until the next action.
    setState(T.idle);
    setFinished(true);
  }, []);

  // Fire at the right moment; recompute after the tab wakes because timeouts are throttled while hidden.
  useEffect(() => {
    if (state.endsAt === null || state.alerted) return;
    // +30 ms: a timeout may run a moment early by Date.now(), and then nothing would end the countdown.
    const id = setTimeout(fire, Math.max(0, state.endsAt - Date.now()) + 30);
    const onVis = () => { setNow(Date.now()); fire(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [state.endsAt, state.alerted, fire]);

  // Display tick while counting down; it also ends the countdown, so it can never sit at 0:00.
  useEffect(() => {
    if (state.endsAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => { setNow(Date.now()); fire(); }, 250);
    return () => clearInterval(id);
  }, [state.endsAt, fire]);

  const persistRecent = useCallback((list: number[]) => {
    setRecent(list);
    void repo.put("timerPresets", { id: PRESET_ID, times: list });
  }, []);

  return {
    state, now,
    remaining: T.remainingSec(state, now),
    active: T.isActive(state),
    paused: T.isPaused(state),
    progress: T.progress(state, now),
    finished,
    dismiss: () => setFinished(false),
    recent,
    start: sec => { setFinished(false); setState(T.start(Date.now(), sec)); },
    pause: () => setState(s => T.pause(s, Date.now())),
    resume: () => setState(s => T.resume(s, Date.now())),
    adjust: d => setState(s => T.adjust(s, Date.now(), d)),
    skip: () => { setFinished(false); setState(T.skip()); },
    addRecent: sec => { if (!(T.PRESETS as readonly number[]).includes(sec)) persistRecent(T.pushRecent(recent, sec)); },
    dropRecent: sec => persistRecent(T.removeRecent(recent, sec)),
  };
}
