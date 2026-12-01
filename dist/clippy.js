import { isRecord } from "./models.js";
function isClippyData(x) {
    return isRecord(x) && Array.isArray(x.framesize) && isRecord(x.animations);
}
const AGENTS = {
    clippy: {
        dir: "assets/clippy",
        frame: [124, 93],
        scale: 1,
        greet: "Greeting",
        leave: "GoodBye",
        idle: ["IdleAtom", "IdleHeadScratch", "IdleFingerTap", "IdleEyeBrowRaise", "IdleSideToSide", "LookDown"],
    },
    bonzi: {
        dir: "assets/bonzi",
        frame: [200, 160],
        scale: 0.6,
        greet: "Greet",
        leave: "Hide",
        idle: ["Idle1_1", "Idle1_2", "Idle1_3", "Idle1_4", "Idle2_1", "Idle2_2"],
    },
};
const cache = new Map();
function load(name) {
    let p = cache.get(name);
    if (!p) {
        p = fetch(`${AGENTS[name].dir}/${name}.json`)
            .then((r) => r.json())
            .then((j) => (isClippyData(j) ? j : null))
            .catch(() => null);
        cache.set(name, p);
    }
    return p;
}
const wait = (ms) => new Promise((r) => window.setTimeout(r, ms));
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const INTROS = [
    "Siema! Wydaje mi się, że to odpowiedź ",
    "Elo benc! Ja bym wybrał ",
    "Halo? To na pewno odpowiedź ",
    "Haiiia! ^_^ Strzelam w ",
];
const MEMES = [
    "Lubię placki!",
    "Stachu? A kto mówi? A kto przy telefonie?",
    "Ale urwał!",
    "All your base are belong to us.",
    "LEEEEEROYYY JEEEENKIIIINS!",
    "Badger badger badger... mushroom, mushroom!",
];
const active = new Map();
const finished = new Set();
const hushes = new Map();
let generation = 0;
export function stopClippy() {
    generation++;
    active.clear();
}
export function renderClippy(key, answer, name = "clippy") {
    if (finished.has(key))
        return null;
    const existing = active.get(key);
    if (existing)
        return existing;
    const agent = AGENTS[name];
    const [w, h] = agent.frame;
    const frame = document.createElement("div");
    frame.className = "clippy";
    frame.style.width = `${(w / 16) * agent.scale}em`;
    frame.style.height = `${(h / 16) * agent.scale}em`;
    const sprite = document.createElement("div");
    sprite.className = "clippy-sprite";
    sprite.style.width = `${w}px`;
    sprite.style.height = `${h}px`;
    sprite.style.backgroundImage = `url("${agent.dir}/map.png")`;
    sprite.style.visibility = "hidden";
    frame.append(sprite);
    const bubble = document.createElement("div");
    bubble.className = "clippy-bubble";
    bubble.hidden = true;
    const box = document.createElement("div");
    box.className = "clippy-box";
    box.append(bubble, frame);
    active.set(key, box);
    void talk(key, name, box, sprite, bubble, answer, generation);
    return box;
}
export function hushClippy(key) {
    hushes.get(key)?.();
}
export function activeClippy(key) {
    return active.get(key) ?? null;
}
async function talk(key, name, box, sprite, bubble, answer, gen) {
    const agent = AGENTS[name];
    const d = await load(name);
    if (!d) {
        bubble.hidden = false;
        bubble.textContent = answer;
        return;
    }
    const alive = () => gen === generation;
    const animate = async (animation) => {
        const leaving = animation === agent.leave;
        for (const [duration, x, y] of d.animations[animation] ?? []) {
            if (!alive())
                return;
            if (x === undefined || y === undefined) {
                if (leaving)
                    sprite.style.visibility = "hidden";
            }
            else {
                sprite.style.visibility = "visible";
                const scale = (parseFloat(getComputedStyle(sprite.parentElement ?? sprite).fontSize) / 16) * agent.scale;
                sprite.style.transform = `scale(${scale})`;
                sprite.style.backgroundPosition = `-${x}px -${y}px`;
            }
            await wait(duration);
        }
        if (alive() && !leaving)
            sprite.style.backgroundPosition = "0px 0px";
    };
    const say = (text, chunk = "") => {
        const nowrap = document.createElement("span");
        nowrap.className = "clippy-answer";
        nowrap.textContent = chunk;
        bubble.replaceChildren(document.createTextNode(text), nowrap);
        bubble.hidden = false;
    };
    let busy = false;
    const play = async (animation) => {
        busy = true;
        await animate(animation);
        busy = false;
    };
    sprite.addEventListener("click", () => {
        if (!busy)
            void play(pick(agent.idle));
    });
    const intro = pick(INTROS);
    let hushed = false;
    let showingAnswer = false;
    const sayAnswer = () => {
        if (hushed)
            return;
        say(intro, answer);
        showingAnswer = true;
    };
    hushes.set(key, () => {
        hushed = true;
        if (showingAnswer)
            bubble.hidden = true;
    });
    await play("Show");
    await play(agent.greet);
    sayAnswer();
    const memeAt = performance.now() + 12000 + Math.random() * 8000;
    const leaveAt = memeAt + 5000 + Math.random() * 10000;
    let idleAt = Math.random() < 0.5 ? performance.now() + 4000 + Math.random() * 15000 : Infinity;
    let memeSaid = false;
    while (alive() && performance.now() < leaveAt) {
        await wait(500);
        if (sprite.isConnected && !busy && performance.now() >= idleAt && performance.now() < memeAt - 3000) {
            idleAt = Infinity;
            await play(pick(agent.idle));
        }
        if (!sprite.isConnected || memeSaid || performance.now() < memeAt)
            continue;
        memeSaid = true;
        showingAnswer = false;
        say(pick(MEMES));
    }
    if (!alive())
        return;
    bubble.hidden = true;
    while (busy)
        await wait(100);
    await animate(agent.leave);
    box.style.visibility = "hidden";
    active.delete(key);
    hushes.delete(key);
    finished.add(key);
}
