const PREFER_DESKTOP_KEY = "ddpm_prefer_desktop_v2";

export function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const isNarrow = window.innerWidth < 900;
  const ua = navigator.userAgent || "";
  const isMobileUa =
    /Android|iPhone|iPod|Mobile|Line\/|CriOS|FxiOS/i.test(ua) &&
    !/iPad|Tablet/i.test(ua);
  const isCoarseSmall =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    window.innerWidth < 1024;
  return isNarrow || isMobileUa || isCoarseSmall;
}

export function prefersDesktop(): boolean {
  try {
    return sessionStorage.getItem(PREFER_DESKTOP_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPreferDesktop(prefer: boolean): void {
  try {
    if (prefer) {
      sessionStorage.setItem(PREFER_DESKTOP_KEY, "1");
    } else {
      sessionStorage.removeItem(PREFER_DESKTOP_KEY);
    }
  } catch {
    // ignore storage errors in restricted webviews
  }
}
