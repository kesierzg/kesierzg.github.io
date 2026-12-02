import { hushClippy, stopClippy } from "./clippy.js";
import { readDebug, renderDebugPanel } from "./debug.js";
import { Clock, newSession, personalityResult, Session, shuffle } from "./logic.js";
import { isPersonality, validatePersonality, validateQuiz, } from "./models.js";
import { detectOS, isChromium } from "./platform.js";
import { renderBsod, renderCorridor, renderError, renderHeader, renderPersonalityQuestion, renderPersonalityResult, renderQuestion, renderSettings, renderStart, renderSummary, updateStats, } from "./renderers.js";
import { QuizStorage } from "./storage.js";
const EEP = "assets/eep.wav";
const TITLES = {
    "wiedza ogólna": "Quiz wiedzy ogólnej",
    chleb: "Jakim chlebem jesteś?",
    rura: "Jakim rodzajem rury hydrauliczno-przemysłowej jesteś?",
    mateusz: "Jaką postacią z Ojca Mateusza jesteś?",
};
function byId(id) {
    const e = document.getElementById(id);
    if (!e)
        throw new Error(`Missing element #${id}`);
    return e;
}
class Sounds {
    constructor() {
        this.muted = false;
        this.music = true;
        this.theme = Object.assign(new Audio("assets/qscv.mp3"), { loop: true, preload: "auto" });
        this.wantTheme = false;
    }
    play(src) {
        if (this.muted)
            return;
        void new Audio(src).play().catch(() => undefined);
    }
    muteAll() {
        this.muted = true;
        this.music = false;
        this.menuTheme(false);
    }
    menuTheme(on) {
        this.wantTheme = on && this.music;
        if (!this.wantTheme) {
            this.theme.pause();
            return;
        }
        if (!this.theme.paused)
            return;
        this.theme.play().catch(() => {
            const retry = () => {
                if (this.wantTheme)
                    void this.theme.play().catch(() => undefined);
            };
            document.addEventListener("pointerdown", retry, { once: true });
            document.addEventListener("keydown", retry, { once: true });
        });
    }
    loopFrom(src, fromSec) {
        const track = new Audio(src);
        track.loop = true;
        track.currentTime = fromSec;
        void track.play().catch(() => undefined);
    }
}
class App {
    constructor(baseQuiz) {
        this.baseQuiz = baseQuiz;
        this.view = byId("view");
        this.sounds = new Sounds();
        this.debug = readDebug();
        this.os = this.debug.os ?? detectOS();
        this.chromium = this.debug.chromium ?? isChromium();
        this.clock = new Clock((d) => this.tick(d));
        this.session = null;
        this.lastTickSecond = -1;
        this.storage = new QuizStorage(baseQuiz.id);
        const s = baseQuiz.ustawienia;
        this.prefs = this.storage.loadPrefs() ?? {
            sound: true,
            limitSec: s.limitCzasuSek ?? null,
            questionCount: Math.min(s.liczbaPytan ?? baseQuiz.pytania.length, baseQuiz.pytania.length),
        };
        this.quiz = this.applyPrefs();
        this.applyCategory();
        new MutationObserver(() => this.syncTheme()).observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
        if (this.os === "windows") {
            const chance = this.debug.bsod ? 1 : 1 / 64;
            this.view.addEventListener("click", (e) => {
                const target = e.target instanceof Element ? e.target.closest("button, label, li") : null;
                if (!target || !this.eggs || Math.random() >= chance)
                    return;
                e.preventDefault();
                e.stopImmediatePropagation();
                this.crash();
            }, true);
        }
        let pending = false;
        const scheduleFit = () => {
            if (pending)
                return;
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                this.fit();
            });
        };
        new MutationObserver(scheduleFit).observe(this.view, {
            childList: true,
            subtree: true,
            characterData: true,
            attributeFilter: ["hidden"],
        });
        window.addEventListener("resize", scheduleFit);
        document.addEventListener("visibilitychange", () => {
            if (!this.session)
                return;
            if (document.hidden)
                this.clock.stop();
            else
                this.clock.start();
        });
    }
    syncTheme() {
        const view = document.body.dataset.view;
        this.sounds.menuTheme(view === "start" || view === "settings");
    }
    get category() {
        return this.prefs.category ?? "chleb";
    }
    get eggs() {
        return this.category === "komputery";
    }
    pool() {
        return this.quiz.pytania.filter((q) => (q.kategoria ?? "komputery") === this.category);
    }
    fit() {
        const screen = byId("screen");
        let scale = 1;
        screen.style.setProperty("--fit", "1");
        for (let i = 0; i < 6; i++) {
            const over = this.view.scrollHeight / this.view.clientHeight;
            if (!(over > 1.005))
                break;
            scale /= over;
            screen.style.setProperty("--fit", String(scale));
        }
    }
    enableDebug() {
        if (this.debug.enabled)
            renderDebugPanel(this.debug, (m) => this.skipToEnd(m));
    }
    showStart() {
        stopClippy();
        this.clock.stop();
        this.session = null;
        document.body.dataset.view = "start";
        const info = isPersonality(this.category) ? null : { ...this.quiz, pytania: this.pool() };
        renderStart(this.view, info, this.storage.loadHistory(), {
            start: () => this.startNew(),
            resume: info ? this.resumable() : null,
            settings: () => this.showSettings(),
        });
    }
    resumable() {
        const saved = this.storage.loadSession();
        if (!saved)
            return null;
        const ids = new Set(this.quiz.pytania.map((q) => q.id));
        if (!saved.questions.every((q) => ids.has(q.questionId)))
            return null;
        return () => this.run(new Session(this.quiz, saved));
    }
    applyCategory() {
        document.body.dataset.category = this.category;
        document.body.dataset.mode = isPersonality(this.category) ? "personality" : "millionaire";
        renderHeader(byId("header"), TITLES[this.category] ?? this.baseQuiz.tytul);
    }
    applyPrefs() {
        const { limitCzasuSek: _, ...rest } = this.baseQuiz.ustawienia;
        const threshold = this.category === "wiedza ogólna" ? 50 : 75;
        const prizeOverrides = this.category === "wiedza ogólna" ? { 55000: 69000 } : { 380000: 420000 };
        const ustawienia = { ...rest, progZaliczenia: threshold, liczbaPytan: this.prefs.questionCount, prizeOverrides };
        this.sounds.muted = !this.prefs.sound;
        this.sounds.music = this.prefs.music ?? true;
        return {
            ...this.baseQuiz,
            ustawienia: this.prefs.limitSec === null ? ustawienia : { ...ustawienia, limitCzasuSek: this.prefs.limitSec },
        };
    }
    showSettings() {
        document.body.dataset.view = "settings";
        renderSettings(this.view, this.prefs, this.pool().length, (p) => {
            this.prefs = p;
            this.storage.savePrefs(p);
            this.quiz = this.applyPrefs();
            this.applyCategory();
            this.syncTheme();
            this.showSettings();
        }, () => this.showStart());
    }
    startNew(onlyIds) {
        if (!onlyIds && isPersonality(this.category)) {
            void this.startPersonality(this.category);
            return;
        }
        const pool = onlyIds ? this.quiz.pytania.filter((q) => onlyIds.includes(q.id)) : this.pool();
        if (pool.length === 0)
            return;
        const count = onlyIds ? pool.length : (this.quiz.ustawienia.liczbaPytan ?? pool.length);
        this.run(new Session(this.quiz, newSession(this.quiz, pool, count)));
    }
    async startPersonality(category) {
        const file = `data/${category}.json`;
        let quiz = null;
        try {
            const res = await fetch(file);
            quiz = validatePersonality((await res.json()));
        }
        catch {
            quiz = null;
        }
        if (!quiz) {
            renderError(this.view, [`Nie można wczytać ${file} albo plik jest błędny.`]);
            return;
        }
        const data = quiz;
        const picks = [];
        document.body.dataset.view = "personality";
        const show = (i) => {
            const q = data.pytania[i];
            if (!q) {
                document.body.dataset.view = "result";
                if (category === "rura")
                    this.sounds.play("assets/metal-pipe.mp3");
                renderPersonalityResult(this.view, data, personalityResult(picks), () => void this.startPersonality(category), () => this.showStart());
                return;
            }
            const order = shuffle(q.odpowiedzi.map((_, k) => k));
            renderPersonalityQuestion(this.view, data, i, order, (result) => {
                this.sounds.play(EEP);
                picks.push(result);
                show(i + 1);
            });
        };
        show(0);
    }
    run(s) {
        this.session = s;
        this.lastTickSecond = -1;
        this.save();
        this.render();
        this.clock.start();
    }
    save() {
        if (this.session)
            this.storage.saveSession(this.session.state);
    }
    render() {
        const s = this.session;
        if (!s)
            return;
        document.body.dataset.view = "game";
        const actions = {
            select: (i) => {
                s.select(i);
                this.sounds.play(EEP);
                this.update();
            },
            submit: () => {
                if (s.submit() === null)
                    return;
                hushClippy(s.state.startedAt);
                this.sounds.play(EEP);
                this.update();
            },
            next: () => {
                s.next();
                this.update();
            },
            back: () => {
                s.back();
                this.update();
            },
            lifeline: (l) => {
                s.useLifeline(l, this.eggs ? this.os : "other");
                this.sounds.play(EEP);
                this.update();
            },
            corridor: () => this.enterCorridor(),
            finish: () => this.finish(),
        };
        renderQuestion(this.view, s, actions, this.prefs.coward ?? true, this.eggs ? "clippy" : "bonzi");
    }
    update() {
        this.save();
        this.render();
    }
    tick(delta) {
        const s = this.session;
        if (!s)
            return;
        if (s.tick(delta)) {
            hushClippy(s.state.startedAt);
            this.sounds.play(EEP);
            this.update();
            return;
        }
        if (s.limitMs !== null && s.currentState.status === "open") {
            const left = Math.ceil((s.limitMs - s.currentState.timeMs) / 1000);
            if (left <= 5 && left !== this.lastTickSecond)
                this.sounds.play(EEP);
            this.lastTickSecond = left;
        }
        this.save();
        updateStats(s);
    }
    enterCorridor() {
        stopClippy();
        this.clock.stop();
        this.session = null;
        this.storage.clearSession();
        this.sounds.muteAll();
        const reveal = renderCorridor();
        window.setTimeout(() => {
            reveal();
            this.sounds.loopFrom("assets/loop.mp3", 1);
        }, 500);
    }
    crash() {
        this.clock.stop();
        this.session = null;
        this.storage.clearSession();
        this.sounds.muteAll();
        renderBsod();
    }
    skipToEnd(mode) {
        if (!this.session)
            this.startNew();
        this.session?.debugCloseAll(mode);
        this.finish();
    }
    finish() {
        const s = this.session;
        if (!s || !s.canFinish())
            return;
        stopClippy();
        this.clock.stop();
        const result = s.result();
        this.storage.saveResult(result);
        this.storage.clearSession();
        this.session = null;
        this.showSummary(result);
    }
    showSummary(r) {
        document.body.dataset.view = "result";
        const chromium = this.chromium && this.eggs;
        if (!r.passed)
            this.sounds.play("assets/otoznie.mp3");
        else if (!chromium)
            this.sounds.play("assets/supahot.mp3");
        const wrongIds = r.answers.filter((x) => x.status !== "correct").map((x) => x.questionId);
        renderSummary(this.view, r, this.quiz.ustawienia.progZaliczenia, {
            back: () => this.showStart(),
            retryWrong: wrongIds.length > 0 ? () => this.startNew(wrongIds) : null,
            export: () => exportResult(r),
        }, chromium);
    }
}
function exportResult(r) {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `wynik-${r.quizId}-${r.date.slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}
async function main() {
    const view = byId("view");
    let data;
    try {
        const res = await fetch("data/quiz.json");
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        data = (await res.json());
    }
    catch (e) {
        renderError(view, [`Nie można pobrać lub sparsować pliku data/quiz.json (${String(e)}).`]);
        return;
    }
    const v = validateQuiz(data);
    if (!v.ok) {
        renderError(view, v.errors);
        return;
    }
    const app = new App(v.quiz);
    app.enableDebug();
    app.showStart();
}
void main();
