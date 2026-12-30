const PREFER_DESKTOP_KEY = "ddpm_prefer_desktop";

export function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const isNarrow = window.innerWidth < 768;
  const ua = navigator.userAgent || "";
  const isMobileUa = /Android|iPhone|iPod|Mobile|Line\//i.test(ua) && !/iPad|Tablet/i.test(ua);
  return isNarrow || isMobileUa;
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
