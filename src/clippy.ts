
import { isRecord } from "./models.js";

type Frame = number[];

interface ClippyData {
  framesize: [number, number];
  animations: Record<string, Frame[]>;
}

function isClippyData(x: unknown): x is ClippyData {
  return isRecord(x) && Array.isArray(x.framesize) && isRecord(x.animations);
}

export type AgentName = "clippy" | "bonzi";

interface Agent {
  dir: string;
  frame: [number, number];
  scale: number;
  greet: string;
  leave: string;
  idle: string[];
}

const AGENTS: Record<AgentName, Agent> = {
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

const cache = new Map<AgentName, Promise<ClippyData | null>>();
function load(name: AgentName): Promise<ClippyData | null> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`${AGENTS[name].dir}/${name}.json`)
      .then((r) => r.json() as Promise<unknown>)
      .then((j) => (isClippyData(j) ? j : null))
      .catch(() => null);
    cache.set(name, p);
  }
  return p;
}

const wait = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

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

const active = new Map<string, HTMLElement>();
const finished = new Set<string>();
const hushes = new Map<string, () => void>();
let generation = 0;

export function stopClippy(): void {
  generation++;
  active.clear();
}

export function renderClippy(key: string, answer: string, name: AgentName = "clippy"): HTMLElement | null {
  if (finished.has(key)) return null;
  const existing = active.get(key);
  if (existing) return existing;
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

export function hushClippy(key: string): void {
  hushes.get(key)?.();
}

export function activeClippy(key: string): HTMLElement | null {
  return active.get(key) ?? null;
}

async function talk(
  key: string,
  name: AgentName,
  box: HTMLElement,
  sprite: HTMLElement,
  bubble: HTMLElement,
  answer: string,
  gen: number,
): Promise<void> {
  const agent = AGENTS[name];
  const d = await load(name);
  if (!d) {
    bubble.hidden = false;
    bubble.textContent = answer;
    return;
  }
  const alive = (): boolean => gen === generation;

  const animate = async (animation: string): Promise<void> => {
    const leaving = animation === agent.leave;
    for (const [duration, x, y] of d.animations[animation] ?? []) {
      if (!alive()) return;
      if (x === undefined || y === undefined) {
        if (leaving) sprite.style.visibility = "hidden";
      } else {
        sprite.style.visibility = "visible";
        const scale = (parseFloat(getComputedStyle(sprite.parentElement ?? sprite).fontSize) / 16) * agent.scale;
        sprite.style.transform = `scale(${scale})`;
        sprite.style.backgroundPosition = `-${x}px -${y}px`;
      }
      await wait(duration);
    }
    if (alive() && !leaving) sprite.style.backgroundPosition = "0px 0px";
  };
  const say = (text: string, chunk = ""): void => {
    const nowrap = document.createElement("span");
    nowrap.className = "clippy-answer";
    nowrap.textContent = chunk;
    bubble.replaceChildren(document.createTextNode(text), nowrap);
    bubble.hidden = false;
  };

  let busy = false;
  const play = async (animation: string): Promise<void> => {
    busy = true;
    await animate(animation);
    busy = false;
  };
  sprite.addEventListener("click", () => {
    if (!busy) void play(pick(agent.idle));
  });

  const intro = pick(INTROS);
  let hushed = false;
  let showingAnswer = false;
  const sayAnswer = (): void => {
    if (hushed) return;
    say(intro, answer);
    showingAnswer = true;
  };
  hushes.set(key, () => {
    hushed = true;
    if (showingAnswer) bubble.hidden = true;
  });
  await play("Show");
  await play(agent.greet);
  sayAnswer();

  const memeAt = performance.now() + 12_000 + Math.random() * 8_000;
  const leaveAt = memeAt + 5_000 + Math.random() * 10_000;
  let idleAt = Math.random() < 0.5 ? performance.now() + 4_000 + Math.random() * 15_000 : Infinity;
  let memeSaid = false;
  while (alive() && performance.now() < leaveAt) {
    await wait(500);
    if (sprite.isConnected && !busy && performance.now() >= idleAt && performance.now() < memeAt - 3_000) {
      idleAt = Infinity;
      await play(pick(agent.idle));
    }
    if (!sprite.isConnected || memeSaid || performance.now() < memeAt) continue;
    memeSaid = true;
    showingAnswer = false;
    say(pick(MEMES));
  }
  if (!alive()) return;
  bubble.hidden = true;
  while (busy) await wait(100);
  await animate(agent.leave);
  box.style.visibility = "hidden";
  active.delete(key);
  hushes.delete(key);
  finished.add(key);
}
