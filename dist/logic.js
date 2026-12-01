export const NO_FRIENDS = "Nie masz przyjaciół.";
export function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}
export function formatTime(ms) {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function roundNice(x) {
    const p = Math.pow(10, Math.floor(Math.log10(x)) - 1);
    return Math.round(x / p) * p;
}
export function prizeLadder(n, overrides = {}) {
    if (n <= 1)
        return [1000000];
    return Array.from({ length: n }, (_, i) => {
        const amount = i === n - 1 ? 1000000 : roundNice(100 * Math.pow(10000, i / (n - 1)));
        return overrides[amount] ?? amount;
    });
}
export function safeLevels(n) {
    return [Math.floor(n / 3) - 1, Math.floor((2 * n) / 3) - 1].filter((x) => x >= 0);
}
export function newSession(quiz, questions, count = questions.length) {
    const s = quiz.ustawienia;
    const picked = (s.losujPytania ? shuffle(questions) : questions).slice(0, count);
    return {
        quizId: quiz.id,
        questions: picked.map((q) => {
            const order = q.odpowiedzi.map((_, i) => i);
            return {
                questionId: q.id,
                answerOrder: s.losujOdpowiedzi ? shuffle(order) : order,
                selected: null,
                status: "open",
                timeMs: 0,
                hidden: [],
            };
        }),
        current: 0,
        sessionTimeMs: 0,
        lifelinesUsed: { fifty: false, audience: false, phone: false },
        startedAt: new Date().toISOString(),
    };
}
export class Session {
    constructor(quiz, state) {
        this.quiz = quiz;
        this.state = state;
        this.byId = new Map(quiz.pytania.map((q) => [q.id, q]));
        const limit = quiz.ustawienia.limitCzasuSek;
        this.limitMs = limit !== undefined ? limit * 1000 : null;
    }
    get count() {
        return this.state.questions.length;
    }
    get currentState() {
        return this.state.questions[this.state.current];
    }
    question(qs) {
        const q = this.byId.get(qs.questionId);
        if (!q)
            throw new Error(`No question with id ${qs.questionId}`);
        return q;
    }
    get currentQuestion() {
        return this.question(this.currentState);
    }
    canGoBack() {
        return this.state.current > 0;
    }
    canGoNext() {
        return this.state.current < this.count - 1;
    }
    back() {
        if (this.canGoBack())
            this.state.current--;
    }
    next() {
        if (this.canGoNext())
            this.state.current++;
    }
    canFinish() {
        return this.state.questions.every((q) => q.status !== "open");
    }
    select(originalIndex) {
        const qs = this.currentState;
        if (qs.status !== "open" || qs.hidden.includes(originalIndex))
            return;
        qs.selected = originalIndex;
    }
    submit() {
        const qs = this.currentState;
        if (qs.status !== "open" || qs.selected === null)
            return null;
        const ok = qs.selected === this.currentQuestion.poprawna;
        qs.status = ok ? "correct" : "wrong";
        return ok;
    }
    tick(deltaMs) {
        this.state.sessionTimeMs += deltaMs;
        const qs = this.currentState;
        if (qs.status !== "open")
            return false;
        qs.timeMs += deltaMs;
        if (this.limitMs !== null && qs.timeMs >= this.limitMs) {
            qs.timeMs = this.limitMs;
            qs.status = "timeout";
            return true;
        }
        return false;
    }
    canUseLifeline(l) {
        const qs = this.currentState;
        if (this.state.lifelinesUsed[l] || qs.status !== "open")
            return false;
        const usedHere = qs.hidden.length > 0 || qs.audienceVotes !== undefined || qs.phoneHint !== undefined;
        if (usedHere)
            return false;
        if (l === "fifty")
            return this.visible(qs).length > 2;
        return true;
    }
    visible(qs) {
        return qs.answerOrder.filter((i) => !qs.hidden.includes(i));
    }
    useLifeline(l, os = "other") {
        if (!this.canUseLifeline(l))
            return;
        const qs = this.currentState;
        const q = this.currentQuestion;
        const wrong = this.visible(qs).filter((i) => i !== q.poprawna);
        this.state.lifelinesUsed[l] = true;
        if (l === "fifty") {
            const keep = shuffle(wrong)[0];
            qs.hidden = wrong.filter((i) => i !== keep);
            if (qs.selected !== null && qs.hidden.includes(qs.selected))
                qs.selected = null;
        }
        else if (l === "audience") {
            qs.audienceVotes = this.audienceVotes(q, wrong, os === "mac");
        }
        else if (os === "linux") {
            qs.phoneHint = NO_FRIENDS;
        }
        else {
            const right = Math.random() < 0.8 || wrong.length === 0;
            const guess = right ? q.poprawna : shuffle(wrong)[0];
            const letter = String.fromCharCode(65 + qs.answerOrder.indexOf(guess));
            qs.phoneHint = `${letter}:\u00a0${q.odpowiedzi[guess]}`;
        }
    }
    audienceVotes(q, wrong, jealous) {
        const votes = new Array(q.odpowiedzi.length).fill(0);
        if (wrong.length === 0) {
            votes[q.poprawna] = 100;
            return votes;
        }
        votes[q.poprawna] = 40 + Math.floor(Math.random() * 36);
        const rest = 100 - votes[q.poprawna];
        const weights = wrong.map(() => Math.random() + 0.1);
        const sum = weights.reduce((a, b) => a + b, 0);
        wrong.forEach((i, n) => {
            votes[i] = Math.floor((rest * weights[n]) / sum);
        });
        votes[q.poprawna] += 100 - votes.reduce((a, b) => a + b, 0);
        if (jealous) {
            const w = shuffle(wrong)[0];
            [votes[w], votes[q.poprawna]] = [votes[q.poprawna], votes[w]];
        }
        return votes;
    }
    debugCloseAll(mode) {
        for (const qs of this.state.questions) {
            if (qs.status !== "open")
                continue;
            const q = this.question(qs);
            const ok = mode === "correct" || (mode === "random" && Math.random() < 0.5);
            qs.selected = ok ? q.poprawna : (q.poprawna + 1) % q.odpowiedzi.length;
            qs.status = ok ? "correct" : "wrong";
            qs.timeMs = 1000 + Math.floor(Math.random() * 10000);
        }
    }
    counters() {
        const qs = this.state.questions;
        return {
            correct: qs.filter((q) => q.status === "correct").length,
            wrong: qs.filter((q) => q.status === "wrong").length,
            unanswered: qs.filter((q) => q.status === "timeout").length,
        };
    }
    get passAt() {
        return Math.ceil((this.quiz.ustawienia.progZaliczenia * this.count) / 100);
    }
    ladder() {
        return prizeLadder(this.count, this.quiz.ustawienia.prizeOverrides);
    }
    prize() {
        const n = this.counters().correct;
        return n === 0 ? 0 : this.ladder()[n - 1];
    }
    result() {
        const c = this.counters();
        const percent = Math.round((c.correct / this.count) * 100);
        const passed = percent >= this.quiz.ustawienia.progZaliczenia;
        return {
            quizId: this.quiz.id,
            date: new Date().toISOString(),
            answers: this.state.questions.map((qs) => {
                const q = this.question(qs);
                return {
                    questionId: q.id,
                    text: q.tresc,
                    answers: q.odpowiedzi,
                    correct: q.poprawna,
                    selected: qs.status === "timeout" ? null : qs.selected,
                    status: qs.status,
                    timeMs: qs.timeMs,
                };
            }),
            totalTimeMs: this.state.sessionTimeMs,
            ...c,
            percent,
            passed,
            prize: passed ? this.prize() : 0,
        };
    }
}
export class Clock {
    constructor(onTick) {
        this.onTick = onTick;
        this.handle = null;
        this.last = 0;
    }
    start() {
        this.stop();
        this.last = performance.now();
        this.handle = window.setInterval(() => {
            const now = performance.now();
            this.onTick(now - this.last);
            this.last = now;
        }, 200);
    }
    stop() {
        if (this.handle !== null)
            window.clearInterval(this.handle);
        this.handle = null;
    }
}
export function personalityResult(picks) {
    const counts = new Map();
    for (const p of picks)
        counts.set(p, (counts.get(p) ?? 0) + 1);
    const best = Math.max(...counts.values());
    const top = [...counts.keys()].filter((k) => counts.get(k) === best);
    return top[Math.floor(Math.random() * top.length)] ?? "";
}
