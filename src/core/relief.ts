/** พื้นต่างระดับและของแข็งของแลนด์มาร์ก: ข้อมูลเดียวกันใช้ทั้งการชน การยืน และการขึ้นลงบันได (พิกัดท้องถิ่น หน้าหัน +z) */
import { LANDMARKS, type Landmark } from '../data/bangkok';
import type { Box } from './types';
import { seeded } from './util';
interface Slab { x: number; z: number; w: number; d: number; h: number; rot?: number }
export interface Relief { floors: Slab[]; solids: Slab[] }
export const ARUN = { rise: 0.3, tread: 0.42, n: 15 };
export function reliefOf(l: Landmark): Relief {
  const [W, D] = l.size, p = l.place, F: Slab[] = [], S: Slab[] = [], TAU = Math.PI * 2;
  const box = (x: number, z: number, w: number, d: number, h: number, rot = 0) => S.push({ x, z, w, d, h, rot }), floor = (x: number, z: number, w: number, d: number, h: number) => F.push({ x, z, w, d, h });
  const round = (x: number, z: number, r: number, h: number) => { for (let i = 0; i < 4; i++) box(x, z, r * 1.848, r * 0.765, h, i * Math.PI / 4); };
  const tiers = (w: number, n: number) => { for (let i = 0; i < n; i++) floor(0, 0, w - i, w - i, i * 0.34 + 0.36); };
  const ubosot = (z: number, w: number, d: number) => { floor(0, z, w + 4, d + 4, 0.5); floor(0, z, w + 2.2, d + 2.2, 1); for (const s of [1, -1]) for (let i = 0; i < 3; i++) floor(0, z + s * (d / 2 + 2.6 - i * 0.4), 4, 0.9, i * 0.3 + 0.32); };
  const chedi = (x: number, z: number, r: number, h: number) => box(x, z, r * 2.5, r * 2.5, h), prang = (x: number, z: number, r: number, h: number) => box(x, z, r * 3.7, r * 3.7, h), guard = (x: number, z: number) => box(x, z, 1.8, 1.8, 4.5);
  const wall = (w: number, d: number, h: number) => { const g = 7, lx = (w - g) / 2, lz = (d - g) / 2; for (const s of [1, -1]) for (const q of [1, -1]) { box(q * (g + lx) / 2, s * d / 2, lx, 0.6, h); box(s * w / 2, q * (g + lz) / 2, 0.6, lz, h); box(q * g / 2, s * d / 2, 1.3, 1.3, h + 1.6); box(s * w / 2, q * g / 2, 1.3, 1.3, h + 1.6); } };
  switch (l.kind) {
    case 'victory': tiers(17, 5); round(0, 0, 2.7, 34); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; round(Math.sin(a) * 5, Math.cos(a) * 5, 1.15, 5); } for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; box(Math.sin(a) * 9.4, Math.cos(a) * 9.4, 1.1, 1.1, 0.8, a); } break;
    case 'democracy': tiers(15, 4); round(0, 0, 2.95, 9); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(x * 4.67, z * 4.67, 0.7, 4.5, 19, Math.atan2(x, z)); break;
    case 'king': tiers(13, 4); box(0, 0, 4.6, 6, 8); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; box(Math.sin(a) * 8, Math.cos(a) * 8, 1.1, 1.1, 1, a); } break;
    case 'swing': tiers(11, 3); for (const s of [1, -1]) { box(s * 2.7, 0, 1.8, 1.8, 20); for (const q of [1, -1]) box(s * 2.7, q * 1.7, 0.7, 0.9, 8); } break;
    case 'palace': wall(W - 3, D - 3, 4.6); ubosot(p!.dz, p!.w, p!.d); chedi(-32, -18, 6.4, 27); box(-32, 2, 12, 12, 10); prang(-14, -28, 1.6, 15); prang(14, -28, 1.6, 15); box(36, -14, 34, 14, 9); for (const [x, z] of [[-13, 14], [13, 14], [-20, -8], [20, 4]]) guard(x, z); for (let i = 0; i < 4; i++) chedi(26 + i * 8, 20, 1.6, 8); break;
    case 'watpho': wall(W - 3, D - 3, 3.6); ubosot(p!.dz, p!.w, p!.d); for (const x of [-31, -24, 24, 31]) chedi(x, -8, 3.2, 19); for (let i = 0; i < 9; i++) if (Math.abs(i - 4) > 1) chedi(-32 + i * 8, 14, 1.1, 6.5); guard(-5, 20); guard(5, 20); break;
    case 'arun': { for (let i = 0; i < 5; i++) floor(0, 14, 30 - i * 4, 30 - i * 4, (i + 1) * 1.5); for (const s of [1, -1]) for (let i = 0; i < ARUN.n; i++) floor(0, 14 + s * (17.1 - i * ARUN.tread), 3, 0.5, (i + 1) * ARUN.rise); prang(0, 14, 4.75, 47); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) prang(x * 12, 14 + z * 12, 1.7, 15); ubosot(p!.dz, p!.w, p!.d); guard(-5, -14); guard(5, -14); break; }
    case 'goldmount': round(0, -8, 21, 20); ubosot(p!.dz, p!.w, p!.d); break;
    case 'wat': wall(W - 2, D - 2, 2.4); ubosot(p!.dz, p!.w, p!.d); if (W > 40) { chedi(-W * 0.33, -D * 0.15, 3.2, 18); box(W * 0.34, -4, 7, 9, 5); for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) box(W * 0.34 + x * 1.6, D * 0.32 + z * 1.6, 0.4, 0.4, 4); box(W * 0.34, D * 0.32, 1, 1, 3.4); guard(-5, D / 2 - 5); guard(5, D / 2 - 5); } else { chedi(-W * 0.36, 0, 1.8, 11); chedi(W * 0.36, 0, 1.8, 11); } break;
    case 'shrine': tiers(13, 3); box(0, 0, 3.4, 3.4, 6); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; box(Math.sin(a) * 3.1, Math.cos(a) * 3.1, 2, 0.5, 1.5, a); } for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; box(Math.sin(a) * 5.2, Math.cos(a) * 5.2, 0.7, 1.5, 2, a); } break;
    case 'station': { const w = p!.w; for (let i = 0; i < 8; i++) box(-w / 2 + 1.4 + i * (w - 2.8) / 7, p!.dz + p!.d / 2 + 1.8, 0.6, 0.6, 4.2); break; }
    case 'grand': for (const s of [-1, -0.4, 0.4, 1]) box(s * p!.w * 0.27, p!.dz + p!.d / 2 + 3.4, 0.7, 0.7, 5); break;
    case 'throne': { const w = p!.w, d = p!.d; floor(0, 0, w + 6, d + 6, 0.7); for (let i = 0; i < 4; i++) floor(0, d / 2 + 4.4 - i * 0.6, 12, 1, i * 0.18 + 0.2); for (let i = 0; i < 9; i++) for (const s of [1, -1]) box(-w / 2 + 2 + i * (w - 4) / 8, s * (d / 2 + 0.6), 0.8, 0.8, 9); break; }
    case 'field': for (let i = 0; i < 9; i++) for (const s of [1, -1]) box(-W / 2 + 4 + i * (W - 8) / 8, s * (D / 2 - 2.5), 0.45, 0.45, 3); break;
    case 'park': case 'jjpark': case 'riverpark': {
      if (['lumphini', 'benjakitti', 'krachao'].includes(l.id)) { const B = l.id === 'benjakitti', rx = B ? W * 0.3 : W * 0.24, rz = B ? D * 0.33 : D * 0.2; for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6 * Math.PI / 2, a = rx * Math.cos(t), b = rz * Math.sin(t); if (!B) box(0, 0, a * 2, b * 2, 0.3); else for (const s of [1, -1]) if (a > 1.6) box(s * (a + 1.35) / 2, 0, a - 1.35, b * 2, 0.3); }
        if (B) { floor(0, 0, 2.4, D * 0.86, 1.1); for (const s of [1, -1]) { for (let i = 0; i < 3; i++) floor(0, s * (D * 0.43 + 0.95 - i * 0.35), 2.4, 0.5, 0.28 * (i + 1)); } } }
      if (l.kind === 'jjpark') box(W * 0.28, -D * 0.28, 4, 4, 15); if (l.kind === 'riverpark') for (let i = 0; i < 12; i++) box(-W / 2 + 4 + i * (W - 8) / 11, D / 2 - 1, 0.3, 0.3, 3.4); if (l.id === 'lumphini') box(W * 0.36, D * 0.4, 4, 4, 8); break; }
    case 'port': { const r = seeded(l.id.length * 31 + l.at[0]); for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { const n = Math.floor(r() * 4); for (let k = 0; k < n; k++) r(); if (n) box(-W / 2 + 14 + i * 13.5, -D / 2 + 12 + j * 9, 11.8, 2.5, n * 2.5); } for (const x of [-34, 12, 46]) for (const [u, v] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) box(x + u, D / 2 - 9 + v, 0.9, 0.9, 26); break; }
  }
  return { floors: F, solids: S };
}
const world = (l: Landmark, s: Slab): Box => { const a = l.r * Math.PI / 180, c = Math.cos(a), n = Math.sin(a); return { cx: l.at[0] + s.x * c + s.z * n, cz: l.at[1] - s.x * n + s.z * c, w: s.w, d: s.d, h: s.h, rot: a + (s.rot ?? 0) }; };
/** ของแข็งทั้งหมดของแลนด์มาร์กในพิกัดโลก */
export const LANDMARK_SOLIDS: Box[] = []; const CELL = 24, grid = new Map<number, (Box & { c: number; s: number })[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
for (const l of LANDMARKS) { const R = reliefOf(l); for (const s of R.solids) LANDMARK_SOLIDS.push(world(l, s)); for (const f of R.floors) { const b = world(l, f), q = { ...b, c: Math.cos(b.rot), s: Math.sin(b.rot) }, r = Math.hypot(b.w, b.d) / 2; for (let x = Math.floor((b.cx - r) / CELL); x <= Math.floor((b.cx + r) / CELL); x++) for (let z = Math.floor((b.cz - r) / CELL); z <= Math.floor((b.cz + r) / CELL); z++) { const k = x * 4096 + z; (grid.get(k) ?? grid.set(k, []).get(k)!).push(q); } } }
/** ความสูงของขั้นบันไดหรือลานที่ยืนอยู่ (0 = พื้นถนน) */
export function reliefAt(x: number, z: number): number { const L = grid.get(key(x, z)); if (!L) return 0; let h = 0; for (const b of L) { if (b.h <= h) continue; const dx = x - b.cx, dz = z - b.cz; if (Math.abs(dx * b.c - dz * b.s) <= b.w / 2 && Math.abs(dx * b.s + dz * b.c) <= b.d / 2) h = b.h; } return h; }
/** สูงเกินก้าวขึ้นไม่ได้ ต่ำเกินไม่กระโดดลง ไถลไปตามขอบแทน คืนค่าว่าถูกกั้นไหม */
export function climb(q: { x: number; z: number }, old: { x: number; z: number }, up = 0.72, down = 1): boolean { const h0 = reliefAt(old.x, old.z), ok = (x: number, z: number) => { const d = reliefAt(x, z) - h0; return d <= up && d >= -down; }; if (ok(q.x, q.z)) return false; if (ok(q.x, old.z)) q.z = old.z; else if (ok(old.x, q.z)) q.x = old.x; else { q.x = old.x; q.z = old.z; } return true; }
