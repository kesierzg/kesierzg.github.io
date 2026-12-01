export function isRecord(x) {
    return typeof x === "object" && x !== null && !Array.isArray(x);
}
function validateQuestion(q, i, errors) {
    const where = `Pytanie #${i + 1}`;
    if (!isRecord(q)) {
        errors.push(`${where}: nie jest obiektem.`);
        return;
    }
    if (typeof q.id !== "number")
        errors.push(`${where}: brak liczbowego pola 'id'.`);
    if (typeof q.tresc !== "string" || q.tresc.trim() === "")
        errors.push(`${where}: brak pola 'tresc'.`);
    const answers = q.odpowiedzi;
    if (!Array.isArray(answers) || answers.length < 2 || !answers.every((a) => typeof a === "string")) {
        errors.push(`${where}: 'odpowiedzi' musi być tablicą co najmniej 2 tekstów.`);
    }
    else if (typeof q.poprawna !== "number" ||
        !Number.isInteger(q.poprawna) ||
        q.poprawna < 0 ||
        q.poprawna >= answers.length) {
        errors.push(`${where}: 'poprawna' musi być indeksem z zakresu 0-${answers.length - 1}.`);
    }
    if (q.kategoria !== undefined && typeof q.kategoria !== "string") {
        errors.push(`${where}: 'kategoria' musi być tekstem.`);
    }
}
export function validateQuiz(data) {
    const errors = [];
    if (!isRecord(data))
        return { ok: false, errors: ["Plik nie zawiera obiektu JSON."] };
    if (typeof data.id !== "string")
        errors.push("Brak tekstowego pola 'id'.");
    if (typeof data.tytul !== "string")
        errors.push("Brak tekstowego pola 'tytul'.");
    if (typeof data.opis !== "string")
        errors.push("Brak tekstowego pola 'opis'.");
    const s = data.ustawienia;
    if (!isRecord(s)) {
        errors.push("Brak obiektu 'ustawienia'.");
    }
    else {
        if (typeof s.losujPytania !== "boolean")
            errors.push("'ustawienia.losujPytania' musi być true/false.");
        if (typeof s.losujOdpowiedzi !== "boolean")
            errors.push("'ustawienia.losujOdpowiedzi' musi być true/false.");
        if (s.limitCzasuSek !== undefined && (typeof s.limitCzasuSek !== "number" || s.limitCzasuSek <= 0)) {
            errors.push("'ustawienia.limitCzasuSek' musi być dodatnią liczbą.");
        }
        if (typeof s.progZaliczenia !== "number" || s.progZaliczenia < 0 || s.progZaliczenia > 100) {
            errors.push("'ustawienia.progZaliczenia' musi być liczbą 0-100.");
        }
        if (s.liczbaPytan !== undefined &&
            (typeof s.liczbaPytan !== "number" || !Number.isInteger(s.liczbaPytan) || s.liczbaPytan < 1)) {
            errors.push("'ustawienia.liczbaPytan' musi być dodatnią liczbą całkowitą.");
        }
    }
    const questions = data.pytania;
    if (!Array.isArray(questions)) {
        errors.push("Brak tablicy 'pytania'.");
    }
    else {
        if (questions.length < 20)
            errors.push(`Wymagane minimum 20 pytań (jest ${questions.length}).`);
        questions.forEach((q, i) => validateQuestion(q, i, errors));
        const ids = questions.filter(isRecord).map((q) => q.id);
        if (new Set(ids).size !== ids.length)
            errors.push("Identyfikatory pytań muszą być unikalne.");
    }
    if (errors.length > 0)
        return { ok: false, errors };
    return { ok: true, quiz: data };
}
export function isSessionState(x) {
    return (isRecord(x) &&
        typeof x.quizId === "string" &&
        Array.isArray(x.questions) &&
        typeof x.current === "number" &&
        typeof x.sessionTimeMs === "number" &&
        isRecord(x.lifelinesUsed));
}
const CATEGORIES = ["komputery", "wiedza ogólna", "chleb", "rura", "mateusz"];
const PERSONALITY = ["chleb", "rura", "mateusz"];
export function isPersonality(c) {
    return c !== undefined && PERSONALITY.includes(c);
}
function isCategory(x) {
    return CATEGORIES.some((c) => c === x);
}
export function validatePersonality(data) {
    if (!isRecord(data) || typeof data.tytul !== "string" || !isRecord(data.wyniki) || !Array.isArray(data.pytania)) {
        return null;
    }
    const results = data.wyniki;
    const resultOk = (r) => isRecord(r) &&
        typeof r.nazwa === "string" &&
        typeof r.kim === "string" &&
        typeof r.opis === "string" &&
        (r.obraz === undefined || typeof r.obraz === "string");
    if (!Object.values(results).every(resultOk))
        return null;
    const answerOk = (a) => isRecord(a) && typeof a.tekst === "string" && typeof a.wynik === "string" && a.wynik in results;
    const questionOk = (q) => isRecord(q) &&
        typeof q.tresc === "string" &&
        Array.isArray(q.odpowiedzi) &&
        q.odpowiedzi.length >= 2 &&
        q.odpowiedzi.every(answerOk);
    if (data.pytania.length === 0 || !data.pytania.every(questionOk))
        return null;
    return data;
}
export function isPrefs(x) {
    return (isRecord(x) &&
        typeof x.sound === "boolean" &&
        (x.music === undefined || typeof x.music === "boolean") &&
        (x.limitSec === null || typeof x.limitSec === "number") &&
        typeof x.questionCount === "number" &&
        (x.coward === undefined || typeof x.coward === "boolean") &&
        (x.category === undefined || isCategory(x.category)));
}
