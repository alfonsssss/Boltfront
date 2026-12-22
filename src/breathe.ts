// Building a map takes about a second of work. It is cut into short steps with a pause between them, so the page never freezes
// (buttons answer, the percentage moves). breathe() only pauses when the last pause is a while ago.
let last = 0; const ch = new MessageChannel(), wait: (() => void)[] = []; ch.port1.onmessage = () => wait.shift()?.();
export async function breathe(ms = 14) { if (performance.now() - last < ms) return; await new Promise<void>((ok) => { wait.push(ok); ch.port2.postMessage(0); }); last = performance.now(); }

/** how far the start has come (0..1): downloads and building steps weigh by what they usually take */
const part: Record<string, [weight: number, done: number]> = {}; let listener: ((p: number) => void) | null = null;
export function progress(id: string, done: number, weight?: number) { const q = (part[id] ??= [weight ?? 1, 0]); if (weight) q[0] = weight; q[1] = Math.max(q[1], Math.min(1, done)); let s = 0, d = 0; for (const [w, v] of Object.values(part)) { s += w; d += w * v; } listener?.(d / s); }
export function onProgress(f: (p: number) => void) { listener = f; }
