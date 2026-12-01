export type OS = "windows" | "mac" | "linux" | "other";

export function detectOS(ua: string = navigator.userAgent): OS {
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X|iPhone|iPad/i.test(ua)) return "mac";
  if (/Linux|Android|CrOS|BSD|SunOS|X11/i.test(ua)) return "linux";
  return "other";
}

export function isChromium(ua: string = navigator.userAgent): boolean {
  return /Chrome\/|Chromium\//.test(ua);
}
