import { activeClippy, AgentName, renderClippy } from "./clippy.js";
import { formatTime, NO_FRIENDS, safeLevels, Session } from "./logic.js";
import { Category, History, isPersonality, Lifeline, PersonalityQuiz, Prefs, Quiz, SessionResult } from "./models.js";

type Attrs = { cls?: string; text?: string; id?: string };

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | null)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (attrs.cls) e.className = attrs.cls;
  if (attrs.id) e.id = attrs.id;
  if (attrs.text !== undefined) e.textContent = attrs.text;
  for (const c of children) if (c) e.append(c);
  return e;
}

function button(text: string, onClick: () => void, disabled = false, cls = "strap-btn"): HTMLButtonElement {
  const b = el("button", { cls, text });
  b.type = "button";
  b.disabled = disabled;
  b.addEventListener("click", onClick);
  return b;
}

function image(src: string, alt: string): HTMLImageElement {
  const img = el("img", { cls: "result-img" });
  img.src = src;
  img.alt = alt;
  img.addEventListener("error", () => img.remove());
  return img;
}

const points = (x: number): string => `${x.toLocaleString("pl-PL")} pkt`;
const letter = (i: number): string => String.fromCharCode(65 + i);
const formatDate = (iso: string | null): string => (iso ? new Date(iso).toLocaleString("pl-PL") : "-");

export function renderHeader(root: HTMLElement, title: string): void {
  root.replaceChildren(el("h1", { text: title }));
}

export function renderError(root: HTMLElement, errors: string[]): void {
  const list = el("ul");
  errors.forEach((e) => list.append(el("li", { text: e })));
  root.replaceChildren(el("section", { cls: "panel error" }, el("h2", { text: "Nie udało się wczytać quizu" }), list));
}

export interface StartActions {
  start(): void;
  resume: (() => void) | null;
  settings(): void;
}

export function renderStart(root: HTMLElement, quiz: Quiz | null, history: History, actions: StartActions): void {
  root.replaceChildren(
    el(
      "section",
      { cls: "start" },
      quiz ? renderInfo(quiz, history) : null,
      el(
        "div",
        { cls: "menu" },
        button("Rozpocznij quiz", actions.start),
        actions.resume ? button("Kontynuuj", actions.resume) : null,
        button("Ustawienia", actions.settings),
      ),
    ),
  );
}

function renderInfo(quiz: Quiz, history: History): HTMLElement {
  const s = quiz.ustawienia;
  const inGame = Math.min(s.liczbaPytan ?? quiz.pytania.length, quiz.pytania.length);
  const info = el("dl", { cls: "info" });
  const add = (k: string, v: string): void => {
    info.append(el("dt", { text: k }), el("dd", { text: v }));
  };
  add("Pytań w grze", `${inGame} (losowane z ${quiz.pytania.length})`);
  add("Limit czasu", s.limitCzasuSek ? `${s.limitCzasuSek} s na pytanie` : "brak");
  add("Próg zaliczenia", `${s.progZaliczenia}%`);
  add("Ostatnia sesja", formatDate(history.lastSession));
  add("Najlepszy wynik", history.bestScore === null ? "-" : `${history.bestScore}%`);
  add("Podejścia", String(history.attempts));
  return info;
}

function choice<T>(label: string, options: [T, string][], current: T, onChange: (v: T) => void): HTMLElement {
  const row = el("div", { cls: "choice" }, el("span", { text: label }));
  for (const [value, text] of options) {
    row.append(button(text, () => onChange(value), false, value === current ? "opt active" : "opt"));
  }
  return row;
}

export function renderSettings(
  root: HTMLElement,
  prefs: Prefs,
  bankSize: number,
  onChange: (p: Prefs) => void,
  back: () => void,
): void {
  const personality = isPersonality(prefs.category);
  const counts = [10, 20, bankSize].filter((n, i, a) => n <= bankSize && a.indexOf(n) === i);
  const shownIf = (show: boolean, row: HTMLElement): HTMLElement => {
    if (!show) row.classList.add("off");
    return row;
  };
  const categories: [Category, string][] = personality
    ? [
        ["chleb", "Chleb"],
        ["rura", "Rura"],
        ["mateusz", "Mateusz"],
      ]
    : [
        ["wiedza ogólna", "Ogólna"],
        ["komputery", "Komputery"],
      ];

  root.replaceChildren(
    el(
      "section",
      { cls: "start settings" },
      el("h2", { text: "Ustawienia" }),
      choice(
        "Tryb",
        [
          [false, "Milionerzy"],
          [true, "Osobowość"],
        ],
        personality,
        (p) => onChange({ ...prefs, category: p ? "chleb" : "komputery" }),
      ),
      choice("Kategoria", categories, prefs.category ?? "chleb", (category) => onChange({ ...prefs, category })),
      choice(
        "Dźwięk",
        [
          [true, "wł."],
          [false, "wył."],
        ],
        prefs.sound,
        (sound) => onChange({ ...prefs, sound }),
      ),
      choice(
        "Muzyka",
        [
          [true, "tak"],
          [false, "nie"],
        ],
        prefs.music ?? true,
        (music) => onChange({ ...prefs, music }),
      ),
      shownIf(
        !personality,
        choice(
          "Limit czasu",
          [
            [15, "15 s"],
            [30, "30 s"],
            [60, "60 s"],
            [null, "brak"],
          ],
          prefs.limitSec,
          (limitSec) => onChange({ ...prefs, limitSec }),
        ),
      ),
      shownIf(
        !personality && bankSize > 0,
        choice(
          "Liczba pytań",
          counts.map((n): [number, string] => [n, String(n)]),
          prefs.questionCount,
          (questionCount) => onChange({ ...prefs, questionCount }),
        ),
      ),
      shownIf(
        !personality,
        choice(
          "Jestem tchórzem",
          [
            [true, "tak"],
            [false, "nie"],
          ],
          prefs.coward ?? true,
          (coward) => onChange({ ...prefs, coward }),
        ),
      ),
      button("Powrót", back),
    ),
  );
}

export interface QuestionActions {
  select(i: number): void;
  submit(): void;
  next(): void;
  back(): void;
  finish(): void;
  lifeline(l: Lifeline): void;
  corridor(): void;
}

const LIFELINES: { id: Lifeline; img: string; name: string }[] = [
  { id: "fifty", img: "ll_5050", name: "50:50" },
  { id: "audience", img: "ll_audience", name: "Pytanie do publiczności" },
  { id: "phone", img: "ll_phone", name: "Telefon do przyjaciela" },
];

export function renderQuestion(
  root: HTMLElement,
  s: Session,
  a: QuestionActions,
  coward: boolean,
  friend: AgentName,
): void {
  const qs = s.currentState;
  const q = s.currentQuestion;
  const closed = qs.status !== "open";

  const lifelines = el("div", { cls: "lifelines" });
  for (const { id, img, name } of LIFELINES) {
    const b = el("button", { cls: "lifeline" });
    b.type = "button";
    b.title = name;
    b.disabled = !s.canUseLifeline(id);
    const icon = el("img");
    icon.src = `assets/${img}${s.state.lifelinesUsed[id] ? "_used" : ""}.png`;
    icon.alt = name;
    b.append(icon);
    b.addEventListener("click", () => a.lifeline(id));
    lifelines.append(b);
  }

  const answers = el("div", { cls: "answers" });
  answers.setAttribute("role", "radiogroup");
  qs.answerOrder.forEach((orig, pos) => {
    const hidden = qs.hidden.includes(orig);
    const cls = ["answer"];
    if (hidden) cls.push("removed");
    if (qs.selected === orig) cls.push(closed ? (orig === q.poprawna ? "correct" : "wrong") : "selected");
    else if (closed && orig === q.poprawna) cls.push("correct");

    const radio = el("input");
    radio.type = "radio";
    radio.name = "answer";
    radio.checked = qs.selected === orig;
    radio.disabled = closed || hidden;
    radio.addEventListener("change", () => a.select(orig));

    answers.append(
      el(
        "label",
        { cls: cls.join(" ") },
        radio,
        el("span", { cls: "letter", text: `${letter(pos)}:` }),
        el("span", { text: hidden ? "" : q.odpowiedzi[orig] }),
      ),
    );
  });

  const feedbackText = { open: "", correct: "Gratulacje", wrong: "XD", timeout: "You're too slow" }[qs.status];
  const feedback = feedbackText
    ? el("div", { cls: `feedback ${qs.status === "correct" ? "ok" : "bad"}`, text: feedbackText })
    : null;

  let hint: HTMLElement | null = null;
  const noFriends = qs.phoneHint === NO_FRIENDS;
  if (qs.audienceVotes || noFriends) {
    hint = el("div", { cls: "hint" });
    if (qs.audienceVotes) {
      const votes = qs.audienceVotes;
      const chart = el("div", { cls: "chart" });
      qs.answerOrder.forEach((orig, pos) => {
        const bar = el("div", { cls: "bar" });
        bar.style.height = `${votes[orig]}%`;
        chart.append(el("div", { cls: "col" }, el("span", { text: `${votes[orig]}%` }), bar, el("b", { text: letter(pos) })));
      });
      hint.append(el("h4", { text: "Głosy publiczności" }), chart);
    }
    if (noFriends) hint.append(el("p", { text: NO_FRIENDS }));
  }

  const agent =
    qs.phoneHint && !noFriends
      ? renderClippy(s.state.startedAt, qs.phoneHint, friend)
      : activeClippy(s.state.startedAt);

  const main = el(
    "section",
    { cls: "game" },
    lifelines,
    el("div", { cls: "question" }, q.kategoria ? el("small", { text: q.kategoria }) : null, el("p", { text: q.tresc })),
    answers,
    feedback,
    hint,
    agent,
    el("div", { cls: "buttons" }, ...(coward ? cowardButtons(s, a) : [mainButton(s, a)])),
  );

  root.replaceChildren(el("div", { cls: "layout" }, main, el("aside", {}, renderStats(s), renderLadder(s, a))));
  updateStats(s);
}

function mainButton(s: Session, a: QuestionActions): HTMLButtonElement {
  const qs = s.currentState;
  if (qs.status === "open") return button("Zatwierdź", a.submit, qs.selected === null);
  if (s.canFinish()) return button("Zakończ", a.finish);
  return button("Następne", a.next, !s.canGoNext());
}

function cowardButtons(s: Session, a: QuestionActions): HTMLButtonElement[] {
  const qs = s.currentState;
  return [
    button("Poprzednie", a.back, !s.canGoBack(), "strap-btn small"),
    button("Zatwierdź", a.submit, qs.status !== "open" || qs.selected === null, "strap-btn small"),
    button("Następne", a.next, !s.canGoNext(), "strap-btn small"),
    button("Zakończ", a.finish, !s.canFinish(), "strap-btn small"),
  ];
}

function renderStats(s: Session): HTMLElement {
  const row = (label: string, id: string): HTMLElement =>
    el("div", { cls: "stat" }, el("span", { text: label }), el("b", { id }));
  return el(
    "div",
    { cls: "panel stats" },
    row("Pytanie", "st-number"),
    row("Czas na pytanie", "st-time"),
    row("Czas sesji", "st-session"),
    row("Poprawne", "st-correct"),
    row("Błędne", "st-wrong"),
    row("Bez odpowiedzi", "st-unanswered"),
    row("Wygrana", "st-prize"),
    s.limitMs !== null ? el("div", { cls: "timebar" }, el("div", { id: "st-timebar" })) : null,
  );
}

export function updateStats(s: Session): void {
  const set = (id: string, text: string): void => {
    const e = document.getElementById(id);
    if (e) e.textContent = text;
  };
  const qs = s.currentState;
  const c = s.counters();
  set("st-number", `${s.state.current + 1}/${s.count}`);
  set("st-time", s.limitMs !== null ? `${formatTime(qs.timeMs)} / ${formatTime(s.limitMs)}` : formatTime(qs.timeMs));
  set("st-session", formatTime(s.state.sessionTimeMs));
  set("st-correct", String(c.correct));
  set("st-wrong", String(c.wrong));
  set("st-unanswered", String(c.unanswered));
  set("st-prize", c.correct >= s.passAt ? points(s.prize()) : "-");
  const bar = document.getElementById("st-timebar");
  if (bar && s.limitMs !== null) {
    const left = Math.max(0, 1 - qs.timeMs / s.limitMs);
    bar.style.width = `${left * 100}%`;
    bar.classList.toggle("alarm", left < 0.25 && qs.status === "open");
  }
}

function renderLadder(s: Session, a: QuestionActions): HTMLElement {
  const safe = safeLevels(s.count);
  const list = el("ol", { cls: "ladder" });
  s.ladder().forEach((amount, i) => {
    const qs = s.state.questions[i];
    const cls = ["rung", qs.status];
    if (i === s.state.current) cls.push("current");
    if (safe.includes(i)) cls.push("safe");
    const li = el(
      "li",
      { cls: cls.join(" ") },
      el("span", { text: String(i + 1) }),
      el("span", { cls: "mark", text: qs.status === "correct" ? "✔" : qs.status === "open" ? "" : "✘" }),
      el("span", { text: i + 1 >= s.passAt ? points(amount) : "" }),
    );
    if (i === 15) li.addEventListener("click", a.corridor);
    list.prepend(li);
  });
  return list;
}

export interface SummaryActions {
  back(): void;
  retryWrong: (() => void) | null;
  export(): void;
}

export function renderSummary(
  root: HTMLElement,
  r: SessionResult,
  threshold: number,
  a: SummaryActions,
  chromium: boolean,
): void {
  const oops = chromium && r.passed;
  const passed = r.passed && !oops;
  const n = r.answers.length;
  const avg = n > 0 ? r.totalTimeMs / n : 0;

  let verdict = "";
  if (oops) verdict = "Wygrałeś, ale przegrałeś, ponieważ używasz przeglądarki opartej na Chromium.";
  else if (!passed) verdict = `Przegryw :( (próg to ${threshold}%).`;

  const chart = el("div", { cls: "chart horizontal" });
  const bars: [string, number, string][] = [
    ["poprawne", r.correct, "ok"],
    ["błędne", r.wrong, "bad"],
    ["bez odpowiedzi", r.unanswered, "none"],
  ];
  for (const [label, count, cls] of bars) {
    const bar = el("div", { cls: `bar ${cls}` });
    bar.style.width = `${n ? (count / n) * 100 : 0}%`;
    chart.append(el("div", { cls: "row" }, el("span", { text: `${label}: ${count}` }), el("div", { cls: "track" }, bar)));
  }

  const mistakes = r.answers.filter((x) => x.status !== "correct");
  const list = el("ol", { cls: "mistakes" });
  for (const m of mistakes) {
    list.append(
      el(
        "li",
        {},
        el("p", { cls: "q", text: m.text }),
        el("p", { cls: "yours", text: `Twoja: ${m.selected === null ? "brak (czas minął)" : m.answers[m.selected]}` }),
        el("p", { cls: "right", text: `Poprawna: ${m.answers[m.correct]}` }),
      ),
    );
  }

  const summary = el(
    "section",
    { cls: "summary" },
    el("h2", { text: "Koniec gry" }),
    oops ? image("assets/oops.jpeg", "Oops") : null,
    passed ? image("assets/supahotfire.gif", "Wygrana") : null,
    r.passed ? null : image("assets/everday-is-suffering.gif", "Przegrana"),
    el(
      "p",
      { cls: passed ? "ok" : "bad" },
      document.createTextNode(`Wynik: ${r.correct}/${n} (${r.percent}%).`),
      verdict ? el("br") : null,
      verdict ? document.createTextNode(verdict) : null,
    ),
    el("p", { text: `Czas: ${formatTime(r.totalTimeMs)}, średnio ${formatTime(avg)} na pytanie.` }),
    chart,
    el(
      "div",
      { cls: "buttons" },
      button("Powrót", a.back),
      mistakes.length ? button("Gdzie poszło źle", () => showMistakes()) : null,
      a.retryWrong ? button("Powtórz błędne", a.retryWrong) : null,
      button("Eksport JSON", a.export),
    ),
  );

  const showMistakes = (): void =>
    root.replaceChildren(
      el(
        "section",
        { cls: "summary" },
        el("h2", { text: "Gdzie poszło źle" }),
        list,
        el("div", { cls: "buttons" }, button("Powrót", () => root.replaceChildren(summary))),
      ),
    );

  root.replaceChildren(summary);
}

export function renderCorridor(): () => void {
  const screen = el("div", { cls: "corridor" });
  document.body.append(screen);
  return () => {
    const img = el("img");
    img.src = "assets/corridor.jpg";
    img.alt = "";
    screen.append(img);
  };
}

export function renderBsod(): void {
  const progress = el("p", { text: "0% ukończono" });
  const screen = el(
    "div",
    { cls: "bsod" },
    el("div", { cls: "bsod-face", text: ":(" }),
    el("p", {
      text: "Twoje urządzenie napotkało problem i wymaga ponownego uruchomienia. Trwa zbieranie informacji o błędzie. Po zakończeniu tego procesu komputer zostanie automatycznie uruchomiony ponownie.",
    }),
    progress,
    el("p", { cls: "bsod-code", text: "Kod zatrzymania: QUIZ_NOT_LESS_THAN_OR_EQUAL" }),
  );
  document.body.append(screen);
  let percent = 0;
  const timer = window.setInterval(() => {
    percent = Math.min(100, percent + Math.ceil(Math.random() * 15));
    progress.textContent = `${percent}% ukończono`;
    if (percent >= 100) window.clearInterval(timer);
  }, 400);
}

export function renderPersonalityQuestion(
  root: HTMLElement,
  quiz: PersonalityQuiz,
  index: number,
  order: number[],
  pick: (result: string) => void,
): void {
  const q = quiz.pytania[index];
  if (!q) return;
  const answers = el("div", { cls: "answers" });
  order.forEach((orig, pos) => {
    const a = q.odpowiedzi[orig];
    if (!a) return;
    const label = el(
      "label",
      { cls: "answer" },
      el("span", { cls: "letter", text: `${letter(pos)}:` }),
      el("span", { text: a.tekst }),
    );
    label.addEventListener("click", () => pick(a.wynik));
    answers.append(label);
  });
  root.replaceChildren(
    el(
      "section",
      { cls: "personality" },
      el(
        "div",
        { cls: "question" },
        el("small", { text: `${index + 1}/${quiz.pytania.length}` }),
        el("p", { text: q.tresc }),
      ),
      answers,
    ),
  );
}

export function renderPersonalityResult(
  root: HTMLElement,
  quiz: PersonalityQuiz,
  key: string,
  again: () => void,
  back: () => void,
): void {
  const r = quiz.wyniki[key];
  root.replaceChildren(
    el(
      "section",
      { cls: "summary personality" },
      el("p", { cls: "result-name", text: r ? `Jesteś ${r.kim}!` : "Jesteś okruszkiem." }),
      r?.obraz ? image(r.obraz, r.nazwa) : null,
      r ? el("p", { text: r.opis }) : null,
      el("div", { cls: "buttons" }, button("Powrót", back), button("Jeszcze raz", again)),
    ),
  );
}
