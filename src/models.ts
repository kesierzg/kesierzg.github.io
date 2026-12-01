export interface Settings {
  losujPytania: boolean;
  losujOdpowiedzi: boolean;
  limitCzasuSek?: number;
  progZaliczenia: number;
  liczbaPytan?: number;
  prizeOverrides?: Record<number, number>;
}

export interface Question {
  id: number;
  tresc: string;
  odpowiedzi: string[];
  poprawna: number;
  kategoria?: string;
}

export interface Quiz {
  id: string;
  tytul: string;
  opis: string;
  ustawienia: Settings;
  pytania: Question[];
}

export type QuestionStatus = "open" | "correct" | "wrong" | "timeout";

export type Lifeline = "fifty" | "audience" | "phone";

export interface QuestionState {
  questionId: number;
  answerOrder: number[];
  selected: number | null;
  status: QuestionStatus;
  timeMs: number;
  hidden: number[];
  audienceVotes?: number[];
  phoneHint?: string;
}

export interface SessionState {
  quizId: string;
  questions: QuestionState[];
  current: number;
  sessionTimeMs: number;
  lifelinesUsed: Record<Lifeline, boolean>;
  startedAt: string;
}

export interface QuestionResult {
  questionId: number;
  text: string;
  answers: string[];
  correct: number;
  selected: number | null;
  status: QuestionStatus;
  timeMs: number;
}

export interface SessionResult {
  quizId: string;
  date: string;
  answers: QuestionResult[];
  totalTimeMs: number;
  correct: number;
  wrong: number;
  unanswered: number;
  percent: number;
  passed: boolean;
  prize: number;
}

export interface History {
  lastSession: string | null;
  bestScore: number | null;
  attempts: number;
}

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

export type ValidationResult = { ok: true; quiz: Quiz } | { ok: false; errors: string[] };

function validateQuestion(q: unknown, i: number, errors: string[]): void {
  const where = `Pytanie #${i + 1}`;
  if (!isRecord(q)) {
    errors.push(`${where}: nie jest obiektem.`);
    return;
  }
  if (typeof q.id !== "number") errors.push(`${where}: brak liczbowego pola 'id'.`);
  if (typeof q.tresc !== "string" || q.tresc.trim() === "") errors.push(`${where}: brak pola 'tresc'.`);
  const answers = q.odpowiedzi;
  if (!Array.isArray(answers) || answers.length < 2 || !answers.every((a) => typeof a === "string")) {
    errors.push(`${where}: 'odpowiedzi' musi być tablicą co najmniej 2 tekstów.`);
  } else if (
    typeof q.poprawna !== "number" ||
    !Number.isInteger(q.poprawna) ||
    q.poprawna < 0 ||
    q.poprawna >= answers.length
  ) {
    errors.push(`${where}: 'poprawna' musi być indeksem z zakresu 0-${answers.length - 1}.`);
  }
  if (q.kategoria !== undefined && typeof q.kategoria !== "string") {
    errors.push(`${where}: 'kategoria' musi być tekstem.`);
  }
}

export function validateQuiz(data: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(data)) return { ok: false, errors: ["Plik nie zawiera obiektu JSON."] };

  if (typeof data.id !== "string") errors.push("Brak tekstowego pola 'id'.");
  if (typeof data.tytul !== "string") errors.push("Brak tekstowego pola 'tytul'.");
  if (typeof data.opis !== "string") errors.push("Brak tekstowego pola 'opis'.");

  const s = data.ustawienia;
  if (!isRecord(s)) {
    errors.push("Brak obiektu 'ustawienia'.");
  } else {
    if (typeof s.losujPytania !== "boolean") errors.push("'ustawienia.losujPytania' musi być true/false.");
    if (typeof s.losujOdpowiedzi !== "boolean") errors.push("'ustawienia.losujOdpowiedzi' musi być true/false.");
    if (s.limitCzasuSek !== undefined && (typeof s.limitCzasuSek !== "number" || s.limitCzasuSek <= 0)) {
      errors.push("'ustawienia.limitCzasuSek' musi być dodatnią liczbą.");
    }
    if (typeof s.progZaliczenia !== "number" || s.progZaliczenia < 0 || s.progZaliczenia > 100) {
      errors.push("'ustawienia.progZaliczenia' musi być liczbą 0-100.");
    }
    if (
      s.liczbaPytan !== undefined &&
      (typeof s.liczbaPytan !== "number" || !Number.isInteger(s.liczbaPytan) || s.liczbaPytan < 1)
    ) {
      errors.push("'ustawienia.liczbaPytan' musi być dodatnią liczbą całkowitą.");
    }
  }

  const questions = data.pytania;
  if (!Array.isArray(questions)) {
    errors.push("Brak tablicy 'pytania'.");
  } else {
    if (questions.length < 20) errors.push(`Wymagane minimum 20 pytań (jest ${questions.length}).`);
    questions.forEach((q, i) => validateQuestion(q, i, errors));
    const ids = questions.filter(isRecord).map((q) => q.id);
    if (new Set(ids).size !== ids.length) errors.push("Identyfikatory pytań muszą być unikalne.");
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, quiz: data as unknown as Quiz };
}

export function isSessionState(x: unknown): x is SessionState {
  return (
    isRecord(x) &&
    typeof x.quizId === "string" &&
    Array.isArray(x.questions) &&
    typeof x.current === "number" &&
    typeof x.sessionTimeMs === "number" &&
    isRecord(x.lifelinesUsed)
  );
}

export interface Prefs {
  sound: boolean;
  music?: boolean;
  limitSec: number | null;
  questionCount: number;
  coward?: boolean;
  category?: Category;
}

const CATEGORIES = ["komputery", "wiedza ogólna", "chleb", "rura", "mateusz"] as const;
export type Category = (typeof CATEGORIES)[number];

const PERSONALITY: readonly Category[] = ["chleb", "rura", "mateusz"];

export function isPersonality(c: Category | undefined): boolean {
  return c !== undefined && PERSONALITY.includes(c);
}

function isCategory(x: unknown): x is Category {
  return CATEGORIES.some((c) => c === x);
}

export interface PersonalityAnswer {
  tekst: string;
  wynik: string;
}

export interface PersonalityQuiz {
  tytul: string;
  wyniki: Record<string, { nazwa: string; kim: string; opis: string; obraz?: string }>;
  pytania: { tresc: string; odpowiedzi: PersonalityAnswer[] }[];
}

export function validatePersonality(data: unknown): PersonalityQuiz | null {
  if (!isRecord(data) || typeof data.tytul !== "string" || !isRecord(data.wyniki) || !Array.isArray(data.pytania)) {
    return null;
  }
  const results = data.wyniki;
  const resultOk = (r: unknown): boolean =>
    isRecord(r) &&
    typeof r.nazwa === "string" &&
    typeof r.kim === "string" &&
    typeof r.opis === "string" &&
    (r.obraz === undefined || typeof r.obraz === "string");
  if (!Object.values(results).every(resultOk)) return null;
  const answerOk = (a: unknown): boolean =>
    isRecord(a) && typeof a.tekst === "string" && typeof a.wynik === "string" && a.wynik in results;
  const questionOk = (q: unknown): boolean =>
    isRecord(q) &&
    typeof q.tresc === "string" &&
    Array.isArray(q.odpowiedzi) &&
    q.odpowiedzi.length >= 2 &&
    q.odpowiedzi.every(answerOk);
  if (data.pytania.length === 0 || !data.pytania.every(questionOk)) return null;
  return data as unknown as PersonalityQuiz;
}

export function isPrefs(x: unknown): x is Prefs {
  return (
    isRecord(x) &&
    typeof x.sound === "boolean" &&
    (x.music === undefined || typeof x.music === "boolean") &&
    (x.limitSec === null || typeof x.limitSec === "number") &&
    typeof x.questionCount === "number" &&
    (x.coward === undefined || typeof x.coward === "boolean") &&
    (x.category === undefined || isCategory(x.category))
  );
}
