import { hushClippy, stopClippy } from "./clippy.js";
import { readDebug, renderDebugPanel, SkipMode } from "./debug.js";
import { Clock, newSession, personalityResult, Session, shuffle } from "./logic.js";
import {
  Category,
  isPersonality,
  PersonalityQuiz,
  Prefs,
  Question,
  Quiz,
  SessionResult,
  validatePersonality,
  validateQuiz,
} from "./models.js";
import { detectOS, isChromium } from "./platform.js";
import {
  QuestionActions,
  renderBsod,
  renderCorridor,
  renderError,
  renderHeader,
  renderPersonalityQuestion,
  renderPersonalityResult,
  renderQuestion,
  renderSettings,
  renderStart,
  renderSummary,
  updateStats,
} from "./renderers.js";
import { QuizStorage } from "./storage.js";

const EEP = "assets/eep.wav";

const TITLES: Partial<Record<Category, string>> = {
  "wiedza ogólna": "Quiz wiedzy ogólnej",
  chleb: "Jakim chlebem jesteś?",
  rura: "Jakim rodzajem rury hydrauliczno-przemysłowej jesteś?",
  mateusz: "Jaką postacią z Ojca Mateusza jesteś?",
};

function byId(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing element #${id}`);
  return e;
}

class Sounds {
  muted = false;
  music = true;
  private readonly theme = Object.assign(new Audio("assets/qscv.mp3"), { loop: true, preload: "auto" });
  private wantTheme = false;

  play(src: string): void {
    if (this.muted) return;
    void new Audio(src).play().catch(() => undefined);
  }

  muteAll(): void {
    this.muted = true;
    this.music = false;
    this.menuTheme(false);
  }

  menuTheme(on: boolean): void {
    this.wantTheme = on && this.music;
    if (!this.wantTheme) {
      this.theme.pause();
      return;
    }
    if (!this.theme.paused) return;
    this.theme.play().catch(() => {
      const retry = (): void => {
        if (this.wantTheme) void this.theme.play().catch(() => undefined);
      };
      document.addEventListener("pointerdown", retry, { once: true });
      document.addEventListener("keydown", retry, { once: true });
    });
  }

  loopFrom(src: string, fromSec: number): void {
    const track = new Audio(src);
    track.loop = true;
    track.currentTime = fromSec;
    void track.play().catch(() => undefined);
  }
}

class App {
  private readonly view = byId("view");
  private readonly storage: QuizStorage;
  private readonly sounds = new Sounds();
  private readonly debug = readDebug();
  private readonly os = this.debug.os ?? detectOS();
  private readonly chromium = this.debug.chromium ?? isChromium();
  private readonly clock = new Clock((d) => this.tick(d));
  private session: Session | null = null;
  private quiz: Quiz;
  private prefs: Prefs;
  private lastTickSecond = -1;

  constructor(private readonly baseQuiz: Quiz) {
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
      this.view.addEventListener(
        "click",
        (e) => {
          const target = e.target instanceof Element ? e.target.closest("button, label, li") : null;
          if (!target || !this.eggs || Math.random() >= chance) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          this.crash();
        },
        true,
      );
    }

    let pending = false;
    const scheduleFit = (): void => {
      if (pending) return;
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
      if (!this.session) return;
      if (document.hidden) this.clock.stop();
      else this.clock.start();
    });
  }

  private syncTheme(): void {
    const view = document.body.dataset.view;
    this.sounds.menuTheme(view === "start" || view === "settings");
  }

  private get category(): Category {
    return this.prefs.category ?? "chleb";
  }

  private get eggs(): boolean {
    return this.category === "komputery";
  }

  private pool(): Question[] {
    return this.quiz.pytania.filter((q) => (q.kategoria ?? "komputery") === this.category);
  }

  private fit(): void {
    const screen = byId("screen");
    let scale = 1;
    screen.style.setProperty("--fit", "1");
    for (let i = 0; i < 6; i++) {
      const over = this.view.scrollHeight / this.view.clientHeight;
      if (!(over > 1.005)) break;
      scale /= over;
      screen.style.setProperty("--fit", String(scale));
    }
  }

  enableDebug(): void {
    if (this.debug.enabled) renderDebugPanel(this.debug, (m) => this.skipToEnd(m));
  }

  showStart(): void {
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

  private resumable(): (() => void) | null {
    const saved = this.storage.loadSession();
    if (!saved) return null;
    const ids = new Set(this.quiz.pytania.map((q) => q.id));
    if (!saved.questions.every((q) => ids.has(q.questionId))) return null;
    return () => this.run(new Session(this.quiz, saved));
  }

  private applyCategory(): void {
    document.body.dataset.category = this.category;
    document.body.dataset.mode = isPersonality(this.category) ? "personality" : "millionaire";
    renderHeader(byId("header"), TITLES[this.category] ?? this.baseQuiz.tytul);
  }

  private applyPrefs(): Quiz {
    const { limitCzasuSek: _, ...rest } = this.baseQuiz.ustawienia;
    const threshold = this.category === "wiedza ogólna" ? 50 : 75;
    const prizeOverrides: Record<number, number> = this.category === "wiedza ogólna" ? { 55_000: 69_000 } : { 380_000: 420_000 };
    const ustawienia = { ...rest, progZaliczenia: threshold, liczbaPytan: this.prefs.questionCount, prizeOverrides };
    this.sounds.muted = !this.prefs.sound;
    this.sounds.music = this.prefs.music ?? true;
    return {
      ...this.baseQuiz,
      ustawienia: this.prefs.limitSec === null ? ustawienia : { ...ustawienia, limitCzasuSek: this.prefs.limitSec },
    };
  }

  private showSettings(): void {
    document.body.dataset.view = "settings";
    renderSettings(
      this.view,
      this.prefs,
      this.pool().length,
      (p) => {
        this.prefs = p;
        this.storage.savePrefs(p);
        this.quiz = this.applyPrefs();
        this.applyCategory();
        this.syncTheme();
        this.showSettings();
      },
      () => this.showStart(),
    );
  }

  private startNew(onlyIds?: number[]): void {
    if (!onlyIds && isPersonality(this.category)) {
      void this.startPersonality(this.category);
      return;
    }
    const pool = onlyIds ? this.quiz.pytania.filter((q) => onlyIds.includes(q.id)) : this.pool();
    if (pool.length === 0) return;
    const count = onlyIds ? pool.length : (this.quiz.ustawienia.liczbaPytan ?? pool.length);
    this.run(new Session(this.quiz, newSession(this.quiz, pool, count)));
  }

  private async startPersonality(category: Category): Promise<void> {
    const file = `data/${category}.json`;
    let quiz: PersonalityQuiz | null = null;
    try {
      const res = await fetch(file);
      quiz = validatePersonality((await res.json()) as unknown);
    } catch {
      quiz = null;
    }
    if (!quiz) {
      renderError(this.view, [`Nie można wczytać ${file} albo plik jest błędny.`]);
      return;
    }
    const data = quiz;
    const picks: string[] = [];
    document.body.dataset.view = "personality";

    const show = (i: number): void => {
      const q = data.pytania[i];
      if (!q) {
        document.body.dataset.view = "result";
        if (category === "rura") this.sounds.play("assets/metal-pipe.mp3");
        renderPersonalityResult(
          this.view,
          data,
          personalityResult(picks),
          () => void this.startPersonality(category),
          () => this.showStart(),
        );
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

  private run(s: Session): void {
    this.session = s;
    this.lastTickSecond = -1;
    this.save();
    this.render();
    this.clock.start();
  }

  private save(): void {
    if (this.session) this.storage.saveSession(this.session.state);
  }

  private render(): void {
    const s = this.session;
    if (!s) return;
    document.body.dataset.view = "game";
    const actions: QuestionActions = {
      select: (i) => {
        s.select(i);
        this.sounds.play(EEP);
        this.update();
      },
      submit: () => {
        if (s.submit() === null) return;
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

  private update(): void {
    this.save();
    this.render();
  }

  private tick(delta: number): void {
    const s = this.session;
    if (!s) return;
    if (s.tick(delta)) {
      hushClippy(s.state.startedAt);
      this.sounds.play(EEP);
      this.update();
      return;
    }
    if (s.limitMs !== null && s.currentState.status === "open") {
      const left = Math.ceil((s.limitMs - s.currentState.timeMs) / 1000);
      if (left <= 5 && left !== this.lastTickSecond) this.sounds.play(EEP);
      this.lastTickSecond = left;
    }
    this.save();
    updateStats(s);
  }

  private enterCorridor(): void {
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

  private crash(): void {
    this.clock.stop();
    this.session = null;
    this.storage.clearSession();
    this.sounds.muteAll();
    renderBsod();
  }

  private skipToEnd(mode: SkipMode): void {
    if (!this.session) this.startNew();
    this.session?.debugCloseAll(mode);
    this.finish();
  }

  private finish(): void {
    const s = this.session;
    if (!s || !s.canFinish()) return;
    stopClippy();
    this.clock.stop();
    const result = s.result();
    this.storage.saveResult(result);
    this.storage.clearSession();
    this.session = null;
    this.showSummary(result);
  }

  private showSummary(r: SessionResult): void {
    document.body.dataset.view = "result";
    const chromium = this.chromium && this.eggs;
    if (!r.passed) this.sounds.play("assets/otoznie.mp3");
    else if (!chromium) this.sounds.play("assets/supahot.mp3");
    const wrongIds = r.answers.filter((x) => x.status !== "correct").map((x) => x.questionId);
    renderSummary(
      this.view,
      r,
      this.quiz.ustawienia.progZaliczenia,
      {
        back: () => this.showStart(),
        retryWrong: wrongIds.length > 0 ? () => this.startNew(wrongIds) : null,
        export: () => exportResult(r),
      },
      chromium,
    );
  }
}

function exportResult(r: SessionResult): void {
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wynik-${r.quizId}-${r.date.slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function main(): Promise<void> {
  const view = byId("view");
  let data: unknown;
  try {
    const res = await fetch("data/quiz.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = (await res.json()) as unknown;
  } catch (e) {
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
