import { useEffect, useState, type RefObject } from "react";

/** Short screens (a phone held sideways): docked bars switch to a one-row layout. */
const SHORT = "(max-height: 520px)";

export function useShortScreen(): boolean {
  const [short, setShort] = useState(() => typeof matchMedia === "function" && matchMedia(SHORT).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(SHORT);
    const on = () => setShort(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return short;
}

/**
 * Keeps a `position: fixed; bottom: 0` bar on the bottom edge of what is actually visible.
 *
 * After rotating the phone or closing the keyboard, iOS (home-screen apps especially) can keep laying fixed
 * elements out against the old viewport, which leaves a bottom bar floating mid-screen until the page scrolls.
 * This measures where the bar really is against the visual viewport and returns the vertical shift that puts it
 * back. It also publishes the bar's height as `--dock-h` on <html>, so pages can pad for it exactly.
 */
export function useDockedBottom(ref: RefObject<HTMLElement | null>): number {
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        document.documentElement.style.setProperty("--dock-h", `${Math.round(el.offsetHeight)}px`);
        // Pinch-zoomed: the visual viewport is a window into the page, so the plain layout position is right.
        if (!vv || vv.scale > 1.01) return setShift(0);
        const visibleBottom = vv.offsetTop + vv.height;
        setShift(prev => {
          const natural = el.getBoundingClientRect().bottom - prev; // where the bar sits without our shift
          const gap = visibleBottom - natural;
          return Math.abs(gap) < 2 || Math.abs(gap) > vv.height ? 0 : Math.round(gap);
        });
      });
    };
    // Rotation settles over a few frames (and longer on iOS), so look again a little later too.
    const later = () => { measure(); setTimeout(measure, 150); setTimeout(measure, 500); setTimeout(measure, 1000); };
    measure();
    vv?.addEventListener("resize", later);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", later);
    window.addEventListener("orientationchange", later);
    window.addEventListener("scroll", measure, { passive: true });
    document.addEventListener("visibilitychange", later);
    const ro = typeof ResizeObserver === "function" && ref.current ? new ResizeObserver(measure) : null;
    if (ro && ref.current) ro.observe(ref.current);
    // A slow safety net for layout changes no event reports.
    const id = setInterval(measure, 1500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
      ro?.disconnect();
      vv?.removeEventListener("resize", later);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", later);
      window.removeEventListener("orientationchange", later);
      window.removeEventListener("scroll", measure);
      document.removeEventListener("visibilitychange", later);
      document.documentElement.style.removeProperty("--dock-h");
    };
  }, [ref]);
  return shift;
}
