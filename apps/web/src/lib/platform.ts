const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";

/** iPadOS 13+ reports itself as macOS; the touch check catches it. */
export const isIOS =
  /iPhone|iPad|iPod/.test(ua) ||
  (ua.includes("Macintosh") && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);

export const isAndroid = /Android/.test(ua);
