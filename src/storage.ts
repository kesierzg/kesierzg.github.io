import { History, isPrefs, isRecord, isSessionState, Prefs, SessionResult, SessionState } from "./models.js";

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export class QuizStorage {
  constructor(private readonly quizId: string) {}

  private key(name: string): string {
    return `quiz:${this.quizId}:${name}`;
  }

  loadSession(): SessionState | null {
    const s = read(this.key("session"));
    return isSessionState(s) && s.quizId === this.quizId ? s : null;
  }

  saveSession(state: SessionState): void {
    write(this.key("session"), state);
  }

  clearSession(): void {
    localStorage.removeItem(this.key("session"));
  }

  loadLastResult(): SessionResult | null {
    const r = read(this.key("last"));
    return isRecord(r) && Array.isArray(r.answers) ? (r as unknown as SessionResult) : null;
  }

  loadHistory(): History {
    const h = read(this.key("history"));
    if (isRecord(h) && typeof h.attempts === "number") return h as unknown as History;
    return { lastSession: null, bestScore: null, attempts: 0 };
  }

  saveResult(result: SessionResult): void {
    write(this.key("last"), result);
    const h = this.loadHistory();
    write(this.key("history"), {
      lastSession: result.date,
      bestScore: Math.max(h.bestScore ?? 0, result.percent),
      attempts: h.attempts + 1,
    } satisfies History);
  }

  loadPrefs(): Prefs | null {
    const p = read(this.key("prefs"));
    return isPrefs(p) ? p : null;
  }

  savePrefs(p: Prefs): void {
    write(this.key("prefs"), p);
  }
}
