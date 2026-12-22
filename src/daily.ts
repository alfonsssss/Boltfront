// Daily challenges: 3 per day, picked from the date (same for everyone that day), progress saved with the rest of the save.
// The first two give XP; the third (hardest) gives a skin that is still locked for the player (or XP if all are owned).
import { SKIN_NAMES, unlockOf, isUnlocked } from './progress';

export type Metric = 'kills' | 'heads' | 'caps' | 'vkills' | 'streaks' | 'abil' | 'wave' | 'wins' | 'winFL' | 'rocketKills' | 'smgKills' | 'spade' | 'assists' | 'battles';
export interface ChDef { id: string; text: string; metric: Metric; n: number; tier: 0 | 1 | 2 }
export const CHALLENGES: ChDef[] = [
  { id: 'k20', text: 'Take out 20 enemy soldiers', metric: 'kills', n: 20, tier: 0 },
  { id: 'c4', text: 'Capture 4 points', metric: 'caps', n: 4, tier: 0 },
  { id: 'a8', text: 'Use your class ability 8 times', metric: 'abil', n: 8, tier: 0 },
  { id: 'as6', text: 'Get 6 assists', metric: 'assists', n: 6, tier: 0 },
  { id: 'b3', text: 'Fight 3 battles', metric: 'battles', n: 3, tier: 0 },
  { id: 'h6', text: 'Score 6 headshots', metric: 'heads', n: 6, tier: 1 },
  { id: 'v2', text: 'Destroy 2 enemy vehicles', metric: 'vkills', n: 2, tier: 1 },
  { id: 's2', text: 'Call in 2 kill-streak rewards', metric: 'streaks', n: 2, tier: 1 },
  { id: 'r5', text: 'Take out 5 soldiers with explosives', metric: 'rocketKills', n: 5, tier: 1 },
  { id: 'smg15', text: 'Take out 15 soldiers with submachine guns', metric: 'smgKills', n: 15, tier: 1 },
  { id: 'sp3', text: 'Take out 3 soldiers with the spade', metric: 'spade', n: 3, tier: 1 },
  { id: 'w2', text: 'Win 2 battles', metric: 'wins', n: 2, tier: 2 },
  { id: 'fl1', text: 'Win a Frontline battle', metric: 'winFL', n: 1, tier: 2 },
  { id: 'wv6', text: 'Reach wave 6 in Waves', metric: 'wave', n: 6, tier: 2 },
  { id: 'k50', text: 'Take out 50 enemy soldiers', metric: 'kills', n: 50, tier: 2 },
];
export const XP_REWARD = [1500, 2500, 4000];
export interface DailySave { day: string; ids: string[]; prog: number[]; done: boolean[] }

export function today(d = new Date()) {
  const q = new URLSearchParams(location.search).get('day'); if (q) return q; // test aid: ?day=2026-12-24
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** the 3 challenges of a day: one from each tier */
export function pickDay(day: string): ChDef[] {
  return [0, 1, 2].map((t) => { const pool = CHALLENGES.filter((c) => c.tier === t); let h = hash(`${day}#${t}`); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return pool[((h ^ (h >>> 15)) >>> 0) % pool.length]; });
}
export function ensureDay(d: DailySave | undefined, day = today()): DailySave {
  if (d && d.day === day) return d;
  return { day, ids: pickDay(day).map((c) => c.id), prog: [0, 0, 0], done: [false, false, false] };
}
export const chById = (id: string) => CHALLENGES.find((c) => c.id === id)!;
const sum = (k: Record<string, number>, ...ids: string[]) => ids.reduce((a, id) => a + (k[id] ?? 0), 0);
/** what the battle has contributed so far to a metric */
export function battleValue(m: Metric, st: { kills: number; heads: number; caps: number; vkills: number; streaks: number; abil: number; assists: number; killsBy: Record<string, number> }, extra: { wave: number; win: boolean; mode: string; over: boolean }) {
  switch (m) {
    case 'kills': return st.kills; case 'heads': return st.heads; case 'caps': return st.caps; case 'vkills': return st.vkills;
    case 'streaks': return st.streaks; case 'abil': return st.abil; case 'assists': return st.assists;
    case 'rocketKills': return sum(st.killsBy, 'rocket', 'grenade', 'charge', 'stinger', 'm79'); case 'smgKills': return sum(st.killsBy, 'mp5', 'smg', 'mac10'); case 'spade': return st.killsBy.spade ?? 0;
    case 'wave': return extra.wave; case 'wins': return extra.over && extra.win && extra.mode !== 'waves' ? 1 : 0;
    case 'winFL': return extra.over && extra.win && extra.mode === 'frontline' ? 1 : 0; case 'battles': return extra.over ? 1 : 0;
  }
}
/** skin reward: the lowest-rank skin the player doesn't have yet */
export function skinReward(xp: number, owned: string[]) {
  const id = Object.keys(SKIN_NAMES).find((s) => !isUnlocked(s, xp, owned)); return id ? { id, name: SKIN_NAMES[id], rank: unlockOf(id)!.rank } : null;
}
