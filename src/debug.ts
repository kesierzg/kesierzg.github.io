import { OS } from "./platform.js";

export interface DebugSettings {
  enabled: boolean;
  os: OS | null;
  chromium: boolean | null;
  bsod: boolean;
}

export type SkipMode = "correct" | "wrong" | "random";

const OSES: OS[] = ["windows", "mac", "linux", "other"];

function isOS(x: string | null): x is OS {
  return x !== null && (OSES as string[]).includes(x);
}

export function readDebug(search: string = location.search): DebugSettings {
  const p = new URLSearchParams(search);
  const os = p.get("os");
  const chromium = p.get("chromium");
  return {
    enabled: p.has("debug"),
    os: isOS(os) ? os : null,
    chromium: chromium === null ? null : chromium === "1",
    bsod: p.get("bsod") === "1",
  };
}

function setParam(name: string, value: string | null): void {
  const url = new URL(location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  location.href = url.toString();
}

function select(label: string, param: string, options: [string, string][], current: string): HTMLLabelElement {
  const sel = document.createElement("select");
  for (const [value, text] of options) {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    o.selected = value === current;
    sel.append(o);
  }
  sel.addEventListener("change", () => setParam(param, sel.value === "" ? null : sel.value));
  const l = document.createElement("label");
  l.append(label + " ", sel);
  return l;
}

export function renderDebugPanel(d: DebugSettings, skip: (mode: SkipMode) => void): void {
  const panel = document.createElement("div");
  panel.className = "debug";

  const title = document.createElement("b");
  title.textContent = "DEBUG";

  const bsod = document.createElement("input");
  bsod.type = "checkbox";
  bsod.checked = d.bsod;
  bsod.addEventListener("change", () => setParam("bsod", bsod.checked ? "1" : null));
  const bsodLabel = document.createElement("label");
  bsodLabel.append(bsod, " BSOD przy każdym kliknięciu");

  const skipButton = (text: string, mode: SkipMode): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => skip(mode));
    return b;
  };

  panel.append(
    title,
    select("System:", "os", [["", "auto"], ["windows", "Windows"], ["mac", "macOS"], ["linux", "Linux"], ["other", "inny"]], d.os ?? ""),
    select("Chromium:", "chromium", [["", "auto"], ["1", "tak"], ["0", "nie"]], d.chromium === null ? "" : d.chromium ? "1" : "0"),
    bsodLabel,
    document.createTextNode("Do końca:"),
    skipButton("wszystko dobrze", "correct"),
    skipButton("wszystko źle", "wrong"),
    skipButton("losowo", "random"),
  );
  document.body.append(panel);
}
