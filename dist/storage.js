import { isPrefs, isRecord, isSessionState } from "./models.js";
function read(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? null : JSON.parse(raw);
    }
    catch {
        return null;
    }
}
function write(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    }
    catch { }
}
export class QuizStorage {
    constructor(quizId) {
        this.quizId = quizId;
    }
    key(name) {
        return `quiz:${this.quizId}:${name}`;
    }
    loadSession() {
        const s = read(this.key("session"));
        return isSessionState(s) && s.quizId === this.quizId ? s : null;
    }
    saveSession(state) {
        write(this.key("session"), state);
    }
    clearSession() {
        localStorage.removeItem(this.key("session"));
    }
    loadLastResult() {
        const r = read(this.key("last"));
        return isRecord(r) && Array.isArray(r.answers) ? r : null;
    }
    loadHistory() {
        const h = read(this.key("history"));
        if (isRecord(h) && typeof h.attempts === "number")
            return h;
        return { lastSession: null, bestScore: null, attempts: 0 };
    }
    saveResult(result) {
        write(this.key("last"), result);
        const h = this.loadHistory();
        write(this.key("history"), {
            lastSession: result.date,
            bestScore: Math.max(h.bestScore ?? 0, result.percent),
            attempts: h.attempts + 1,
        });
    }
    loadPrefs() {
        const p = read(this.key("prefs"));
        return isPrefs(p) ? p : null;
    }
    savePrefs(p) {
        write(this.key("prefs"), p);
    }
}
