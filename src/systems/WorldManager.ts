/** ผังกรุงเทพ: วางอาคารเลียบถนนโค้ง ประตู วัตถุกลางแจ้ง ที่จอดรถ ย่านที่ล็อก และการชน — ไม่มี three.js */
import { climb, LANDMARK_SOLIDS, reliefAt } from '../core/relief';
import { bathObjects, splitBath } from '../core/bath';
import { INTERIORS, OBJS, PLACES, STOPS, WINS } from '../core/content';
import { dress } from '../core/dress';
import { BRANDS, genInterior, KIND, kindFor } from '../core/interiorGen';
import type { Box, Interior, Place, WorldObj } from '../core/types';
import { clamp, dist, seeded } from '../core/util';
import type { Game } from '../core/Game';
import { LANDMARKS, RIVER_W, ZONES, type P2 } from '../data/bangkok';
import { NET, riverD, westBank, type Edge } from './RoadNet';
export const walkW = (e: { soi: boolean }) => (e.soi ? 1.7 : 3.3);
export interface Spot { id: string; x: number; z: number; yaw: number; model: string; color: string }
export interface Gate { x: number; z: number; yaw: number; w: number; a: string; b: string }
const CELL = 38, ck = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
const loc = (b: Box, x: number, z: number): P2 => { const dx = x - b.cx, dz = z - b.cz, c = Math.cos(b.rot), s = Math.sin(b.rot); return [dx * c - dz * s, dx * s + dz * c]; };
export const toWorld = (b: { cx: number; cz: number; rot: number }, lx: number, lz: number): P2 => [b.cx + lx * Math.cos(b.rot) + lz * Math.sin(b.rot), b.cz - lx * Math.sin(b.rot) + lz * Math.cos(b.rot)];
export const inBox = (b: Box, x: number, z: number, m = 0) => { if (Math.abs(x - b.cx) + Math.abs(z - b.cz) > b.w + b.d + m * 2) return false; const [u, v] = loc(b, x, z); return Math.abs(u) < b.w / 2 + m && Math.abs(v) < b.d / 2 + m; };
const corners = (b: Box, m = 0): P2[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => toWorld(b, i * (b.w / 2 + m), j * (b.d / 2 + m)));
export function overlap(a: Box, b: Box, m = 0) { const r = Math.hypot(a.w, a.d) / 2 + Math.hypot(b.w, b.d) / 2 + m; if (Math.abs(a.cx - b.cx) > r || Math.abs(a.cz - b.cz) > r) return false; const A = corners(a, m / 2), B = corners(b, m / 2); for (const t of [a.rot, a.rot + Math.PI / 2, b.rot, b.rot + Math.PI / 2]) { const c = Math.cos(t), s = -Math.sin(t); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of A) { const v = p[0] * c + p[1] * s; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const p of B) { const v = p[0] * c + p[1] * s; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } if (a1 < b0 || b1 < a0) return false; } return true; }
export const STOP_AT: { x: number; z: number; yaw: number; name: string }[] = [], WIN_AT: typeof STOP_AT = [];

export class WorldManager {
  net = NET; places: Place[] = []; byId = new Map<string, Place>(); npcHomes: string[] = []; outdoor: WorldObj[] = []; cells = new Map<number, Box[]>(); solids: Box[] = []; sacred: Box[] = []; parking: Spot[] = []; gates: Gate[] = []; lots: Box[] = [];
  private dcache = new Map<number, string>(); private pcells = new Map<number, Box[]>(); private n = 0;
  constructor(private g: Game) { this.build(); }
  districtAt(x: number, z: number): string {
    const k = Math.round(x / 6) * 8192 + Math.round(z / 6), c = this.dcache.get(k); if (c) return c; let b = 'TH'; if (!westBank(x, z)) { let m = 1e12; for (const id in ZONES) if (id !== 'TH') for (const s of ZONES[id].seeds) { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < m) { m = d; b = id; } } } this.dcache.set(k, b); return b;
  }
  districtName(x: number, z: number) { return ZONES[this.districtAt(x, z)].name; }
  unlocked(zone: string) { return !this.g.s || this.g.s.zones.includes(zone); }
  open(p: { district: string }) { return this.unlocked(p.district); }
  private put(b: Box) { const r = Math.hypot(b.w, b.d) / 2; for (let x = Math.floor((b.cx - r) / CELL); x <= Math.floor((b.cx + r) / CELL); x++) for (let z = Math.floor((b.cz - r) / CELL); z <= Math.floor((b.cz + r) / CELL); z++) { const k = x * 4096 + z; (this.pcells.get(k) ?? this.pcells.set(k, []).get(k)!).push(b); } }
  /** ลองวางกล่อง: ไม่ทับถนน แม่น้ำ ราง แลนด์มาร์ก หรืออาคารอื่น */
  private fits(b: Box, road = 1.5): boolean {
    const nx = Math.ceil(b.w / 5), nz = Math.ceil(b.d / 5); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { if (i && i < nx && j && j < nz) continue; const [x, z] = toWorld(b, (i / nx - 0.5) * b.w, (j / nz - 0.5) * b.d); if (NET.clearance(x, z) < road || riverD(x, z) < RIVER_W / 2 + 7) return false; for (const p of NET.rail.pts) if (Math.abs(p[0] - x) < 6.5 && Math.abs(p[1] - z) < 6.5) return false; }
    const r = Math.hypot(b.w, b.d) / 2; for (let x = Math.floor((b.cx - r) / CELL); x <= Math.floor((b.cx + r) / CELL); x++) for (let z = Math.floor((b.cz - r) / CELL); z <= Math.floor((b.cz + r) / CELL); z++) for (const o of this.pcells.get(x * 4096 + z) ?? []) if (overlap(b, o, 0.5)) return false; return true;
  }
  /** กล่องหันหน้าเข้าถนน ที่ระยะ s ของ edge */
  private lot(e: Edge, s: number, side: 1 | -1, w: number, d: number, h: number, set: number): Box { const q = NET.along(e, s), nx = q.tz * side, nz = -q.tx * side, o = e.w / 2 + walkW(e) + set + d / 2; return { cx: q.x + nx * o, cz: q.z + nz * o, w, d, h, rot: Math.atan2(-nx, -nz) }; }
  private build() {
    const L = new Map<string, Box>(); for (const l of LANDMARKS) { const b: Box = { cx: l.at[0], cz: l.at[1], w: l.size[0], d: l.size[1], rot: l.r * Math.PI / 180, h: 1 }; L.set(l.id, b); this.put(b); if (l.sacred) this.sacred.push(b); }
    for (const l of LANDMARKS) if (l.place) { const b = L.get(l.id)!, q = l.place, [cx, cz] = toWorld(b, 0, q.dz), bx: Box = { cx, cz, w: q.w, d: q.d, h: q.h, rot: b.rot }; this.add({ id: l.id, name: l.name, type: q.type, tpl: q.tpl, open: q.open, close: q.close, landmark: l.kind, door: toWorld(bx, 0, q.d / 2 + 1.6), box: bx, yaw: b.rot, district: this.districtAt(l.at[0], l.at[1]) }); }
    // สถานที่หลัก: หาแปลงว่างที่ใกล้จุดในแผนที่จริงที่สุด
    for (const d of PLACES) {
      if (d.outdoor) { const e = d.entry!; this.add({ ...d, door: e, box: null, yaw: 0, district: this.districtAt(e[0], e[1]) }); continue; }
      let best: Box | null = null, bd = 1e9; const home = this.districtAt(d.near![0], d.near![1]);
      for (const e of NET.edges) { if (e.bridge || Math.min(...e.pts.map(p => dist(p[0], p[1], d.near![0], d.near![1]))) > Math.min(bd, 170) + 30) continue; for (const side of [1, -1] as const) for (let s = d.w! / 2 + 4; s < e.len - d.w! / 2 - 4; s += 5) { const b = this.lot(e, s, side, d.w!, d.d!, d.h!, d.yard ? 4 : 0.4), k = dist(b.cx, b.cz, d.near![0], d.near![1]) + (this.districtAt(b.cx, b.cz) === home ? 0 : 400) + (d.secret ? (e.soi ? 0 : 40) : e.soi ? 22 : 0); if (k < bd && this.fits(b)) { bd = k; best = b; } } }
      if (!best) throw new Error('หาแปลงไม่ได้ ' + d.id); this.put(best); this.add({ ...d, door: toWorld(best, 0, best.d / 2 + 1.4), box: best, yaw: best.rot, district: this.districtAt(best.cx, best.cz) });
    }
    this.fill(); this.assign(); this.furnishStreets();
    this.solids.push(...LANDMARK_SOLIDS); for (const b of this.solids) this.index(b);
    // ด่านกั้นย่าน
    for (const e of NET.edges) { let a = this.districtAt(e.pts[0][0], e.pts[0][1]); for (let s = 3; s < e.len; s += 3) { const q = NET.along(e, s), b = this.districtAt(q.x, q.z); if (b !== a) { this.gates.push({ x: q.x, z: q.z, yaw: Math.atan2(q.tx, q.tz), w: e.w, a, b }); a = b; } } }
  }
  private index(b: Box) { const r = Math.hypot(b.w, b.d) / 2 + 3; for (let x = Math.floor((b.cx - r) / CELL); x <= Math.floor((b.cx + r) / CELL); x++) for (let z = Math.floor((b.cz - r) / CELL); z <= Math.floor((b.cz + r) / CELL); z++) { const k = x * 4096 + z; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b); } }
  /** ลำต้นไม้และเสา (ตำแหน่งมาจากฝั่งภาพ) */
  trunk(x: number, z: number, r: number) { const b: Box = { cx: x, cz: z, w: r * 2, d: r * 2, rot: 0, h: 0 }; const X = Math.floor(x / CELL), Z = Math.floor(z / CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if ((i === 0 || Math.floor((x + i * 1.5) / CELL) !== X) && (j === 0 || Math.floor((z + j * 1.5) / CELL) !== Z)) { const k = (X + i) * 4096 + Z + j; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b); } }
  private add(p: Place) { if (this.byId.has(p.id)) throw new Error('สถานที่ซ้ำ ' + p.id); this.places.push(p); this.byId.set(p.id, p); if (p.box) this.solids.push(p.box); }
  /** อาคารเติมเมืองทั้งสองฝั่งถนน ทุกหลังเข้าได้ */
  private fill() {
    const r = seeded(77); let n = 0; const order = [...NET.edges].filter(e => !e.bridge).sort((a, b) => b.w - a.w || a.i - b.i);
    for (const e of order) for (const side of [1, -1] as const) {
      let s = 7; while (s < e.len - 6) {
        const q = NET.along(e, s), D = this.districtAt(q.x, q.z), Z = ZONES[D]; let st: string = Z.style; if (st === 'mix') st = e.soi ? (r() < 0.55 ? 'house' : 'shop') : r() < 0.2 ? 'tower' : 'shop'; if (st === 'tower' && e.soi) st = r() < 0.4 ? 'shop' : 'house'; if (st === 'tower' && r() < 0.42) st = 'shop'; if (st === 'old') st = 'shop'; if (st === 'indus') st = r() < 0.45 ? 'ware' : 'shop'; if (st === 'house' && !e.soi && r() < 0.45) st = 'shop';
        let w = st === 'tower' ? 19 + r() * 9 : st === 'ware' ? 16 + r() * 8 : st === 'house' ? 11.5 + r() * 2.5 : 8.5 + r() * 4, d = st === 'tower' ? 18 + r() * 7 : st === 'ware' ? 17 : st === 'house' ? 10 + r() * 2 : 12 + r() * 4, h = st === 'tower' ? Z.h[0] + r() * (Z.h[1] - Z.h[0]) : st === 'ware' ? 7 + r() * 5 : st === 'house' ? 5 + r() * 2 : Z.style === 'old' ? Z.h[0] + r() * (Z.h[1] - Z.h[0]) : 8.5 + Math.floor(r() * 3) * 3.2; const set = st === 'house' ? 4 : 0.4 + (st === 'tower' ? 1.5 : 0); let ok = false;
        for (const k of [1, 0.75, 0.58]) { const b = this.lot(e, s + w * (k < 0.7 ? 0.7 : 1) / 2, side, w * (k < 0.7 ? 0.7 : 1), d * k, h, set); if (s + b.w > e.len - 4 || b.w < 7.5 || b.d < 8 || !this.fits(b)) continue; if (st === 'tower' && b.w < 14) { st = 'shop'; b.h = 12; } const seed = Math.floor(r() * 1e9), kind = kindFor(st, D, seed), K = KIND[kind]; this.put(b); this.add({ id: 'g' + n++, name: K.names[seed % K.names.length], type: K.type ?? 'gen', gen: { kind, seed, st }, open: K.open, close: K.close, door: toWorld(b, 0, b.d / 2 + 1.4), box: b, yaw: b.rot, district: D }); s += b.w + (st === 'house' ? 1.5 : r() < 0.12 ? 3.5 : 0.35); ok = true; break; }
        if (!ok) s += 4;
      }
    }
  }
  /** กระจายสาธารณูปโภคให้ทั่วเมือง: ร้านสะดวกซื้อ ห้องน้ำสาธารณะ ธนาคาร ฟิตเนส ฯลฯ แล้วแบ่งบ้านให้ NPC */
  private assign() {
    const gens = this.places.filter(p => p.gen), spread = (type: string, n: number, gap: number, ok: (p: Place) => boolean, name: (i: number, p: Place) => string, id: (i: number) => string, o: Partial<Place>) => { const got: Place[] = this.places.filter(p => p.type === type && p.box); let i = 0; for (const z in ZONES) { const pool = gens.filter(p => p.gen && p.district === z && ok(p)); for (let k = 0; k < n && pool.length; k++) { let b: Place | null = null, bd = gap; for (const p of pool) { if (!p.gen) continue; const d = Math.min(400, ...got.map(q => dist(q.door[0], q.door[1], p.door[0], p.door[1]))); if (d > bd) { bd = d; b = p; } } if (!b) break; got.push(b); this.byId.delete(b.id); const seed = b.gen!.seed; b.gen = undefined; Object.assign(b, { id: id(i), type, tpl: type, name: name(i, b), seed, ...o }); b.box!.h = Math.min(b.box!.h, 12); this.byId.set(b.id, b); i++; } } };
    const main = (p: Place) => p.gen!.st === 'shop' && p.box!.w > 8.6 && p.box!.d > 9;
    spread('store', 5, 95, main, (i, p) => BRANDS[i % 3 === 2 ? 1 : 0] + ' ' + NET.nearest(p.door[0], p.door[1])!.e.name.replace('ถนน', ''), i => 'store' + (i + 2), { open: 0, close: 24 });
    spread('toilet', 4, 110, p => p.gen!.st !== 'tower', (_, p) => 'ห้องน้ำสาธารณะ ' + ZONES[p.district].short, i => 'wc' + i, { open: 0, close: 24 }); for (const p of this.places) if (p.type === 'toilet') p.box!.h = 4.2;
    spread('noodle', 2, 120, main, (i, p) => ['ก๋วยเตี๋ยวไก่ตุ๋น', 'ข้าวมันไก่', 'ข้าวแกงป้านา', 'ก๋วยจั๊บญวน'][i % 4] + ' ' + ZONES[p.district].short, i => 'eat' + i, { open: 6, close: 23 });
    spread('bank', 1, 200, main, () => 'ธนาคารสยามรุ่งเรือง สาขาย่อย', i => 'bank' + (i + 2), { open: 8, close: 18 }); spread('gym', 1, 250, main, (_, p) => 'ฟิตเนส ' + ZONES[p.district].short, i => 'gym' + (i + 2), { open: 6, close: 23 });
    spread('cafe', 1, 200, main, (_, p) => 'คาเฟ่ ' + ZONES[p.district].short, i => 'cafe' + (i + 2), { open: 7, close: 21 }); spread('garage', 1, 250, main, (_, p) => 'อู่ซ่อม–พ่นสี ' + ZONES[p.district].short, i => 'garage' + (i + 2), { open: 0, close: 24 });
    { const p = gens.filter(p => p.gen?.kind === 'hotel' && p.district === 'PHY')[0] ?? gens.filter(p => p.gen && p.district === 'PHY')[0]; this.byId.delete(p.id); p.gen = undefined; Object.assign(p, { id: 'guesthouse', type: 'guesthouse', tpl: 'guesthouse', name: 'เกสต์เฮาส์รางน้ำ', seed: 7, open: 0, close: 24 }); p.box!.h = Math.min(p.box!.h, 14); this.byId.set(p.id, p); }
    for (const z in ZONES) { const l = gens.filter(p => p.gen && p.district === z && (p.gen.kind === 'house' || p.gen.kind === 'apt')), n = z === 'PHY' ? 9 : 5; for (let i = 0; i < Math.min(n, l.length); i++) { const p = l[Math.floor(i * l.length / n)]; this.byId.delete(p.id); p.id = 'nh' + this.npcHomes.length; p.type = 'npchome'; p.npcHome = true; p.name = 'บ้านเลขที่ ' + (11 + this.npcHomes.length * 7) + ' ' + NET.nearest(p.door[0], p.door[1])!.e.name.replace('ถนน', ''); this.byId.set(p.id, p); this.npcHomes.push(p.id); } }
  }
  private obj(type: string, x: number, z: number, rot = 0, solid = true, ref?: string) { const def = OBJS[type]; if (!def) throw new Error('ไม่รู้จักวัตถุ ' + type); this.outdoor.push({ uid: 'o' + this.n++, type, def, x, z, r: rot * 180 / Math.PI, outdoor: true, ref }); if (solid && def.solid !== false) this.solids.push({ cx: x, cz: z, w: def.size[0], d: def.size[1], rot, h: 1 }); }
  /** จุดบนทางเท้าใกล้พิกัด หันหน้าเข้าถนน */
  private kerb(x: number, z: number, off = 0): { x: number; z: number; yaw: number } | null {
    let best: { x: number; z: number; yaw: number } | null = null, bd = 1e9; for (const e of NET.edges) { if (e.bridge || e.soi || Math.min(...e.pts.map(p => dist(p[0], p[1], x, z))) > 90) continue; for (const side of [1, -1] as const) for (let s = 14; s < e.len - 14; s += 6) { const q = NET.along(e, s), nx = q.tz * side, nz = -q.tx * side, o = e.w / 2 + 1.3 + off, X = q.x + nx * o, Z = q.z + nz * o, d = dist(X, Z, x, z); if (d < bd && this.free(X, Z, 2.4) && NET.clearance(X, Z) > 0.7) { bd = d; best = { x: X, z: Z, yaw: Math.atan2(-nx, -nz) }; } } } return best;
  }
  private used: P2[] = []; private free(x: number, z: number, m: number) { return !this.used.some(u => dist(u[0], u[1], x, z) < m + 2.2) && !this.places.some(p => Math.abs(p.door[0] - x) < m + 1.4 && Math.abs(p.door[1] - z) < m + 1.4) && !(this.pcells.get(ck(x, z)) ?? []).some(b => inBox(b, x, z, 0.4)); }
  private furnishStreets() {
    const r = seeded(404), mark = (x: number, z: number) => this.used.push([x, z]);
    for (const [name, at] of STOPS) { const k = this.kerb(at[0], at[1])!; mark(k.x, k.z); STOP_AT.push({ ...k, name }); this.obj('o_busstop', k.x, k.z, k.yaw); }
    for (const [name, at] of WINS) { const k = this.kerb(at[0], at[1])!; mark(k.x, k.z); WIN_AT.push({ ...k, name }); this.obj('o_win', k.x, k.z, k.yaw); }
    for (const L of NET.bts) for (const s of L.st) { for (const sd of [1, -1]) { const e = NET.nearest(s.x, s.z)!.e; let done = false; for (const o of [e.w / 2 + 1.8, e.w / 2 + 2.6, 13]) { if (done) break; for (const t of [0, 8, -8, 16, -16, 24, -24]) { const x = s.x + s.tz * sd * o + s.tx * t, z = s.z - s.tx * sd * o + s.tz * t; if (NET.clearance(x, z) < 1.4 || !this.free(x, z, 1.6)) continue; mark(x, z); this.obj('o_bts', x, z, Math.atan2(s.tx, s.tz), true, s.name); done = true; break; } } } for (let t = -18; t <= 18; t += 18) void t; }
    for (const L of NET.bts) for (let s = 10; s < L.len; s += 26) { const q = NET.along(L, s); if (riverD(q.x, q.z) < RIVER_W / 2 + 4 || NET.ringAt(q.x, q.z) && dist(q.x, q.z, 1000, 270) < 20) continue; if (L.id === 'sil' && this.pillars.some(p => dist(p[0], p[1], q.x, q.z) < 12)) continue; this.pillars.push([q.x, q.z]); this.solids.push({ cx: q.x, cz: q.z, w: 1.6, d: 1.6, rot: 0, h: 9 }); }
    for (const [name, t] of [['หัวลำโพง', 0.03], ['ยมราช', 0.44], ['สามเสน', 0.74], ['กรุงเทพอภิวัฒน์', 0.97]] as [string, number][]) { const q = NET.along(NET.rail, NET.rail.len * t); for (const sd of [1, -1]) { const x = q.x + q.tz * sd * 5.2, z = q.z - q.tx * sd * 5.2; if (NET.clearance(x, z) < 1 || !this.free(x, z, 0.5)) continue; mark(x, z); this.obj('o_srt', x, z, Math.atan2(-q.tz * sd, q.tx * sd), true, name); break; } }
    // ปั๊มน้ำมัน
    for (const at of [[1080, 268], [1240, 440], [1020, -20], [740, 860], [1300, 1100], [1420, 60], [1590, 640], [110, 700], [620, 372], [860, 940]] as P2[]) { const k = this.kerb(at[0], at[1], 0.2); if (k) { mark(k.x, k.z); this.obj('o_pump', k.x, k.z, k.yaw); } }
    // เฟอร์นิเจอร์ถนน รถเข็นอาหาร และรถจอด
    let pid = 0; for (const e of NET.edges) { if (e.bridge) continue; for (const side of [1, -1]) for (let s = 13 + r() * 9; s < e.len - 13; s += e.soi ? 17 : 13) {
      const q = NET.along(e, s), nx = q.tz * side, nz = -q.tx * side, yaw = Math.atan2(-nx, -nz), D = this.districtAt(q.x, q.z), k = r(); const x = q.x + nx * (e.w / 2 + 0.9), z = q.z + nz * (e.w / 2 + 0.9); if (!e.soi && k < 0.36 && this.free(x, z, 1.3) && NET.clearance(x, z) > 0.4) { const t = k < 0.1 ? 'o_cart' : k < 0.15 ? 'o_cart2' : k < 0.21 ? 'o_bin' : k < 0.26 ? 'o_vending' : k < 0.31 ? 'o_bench' : 'o_planter'; mark(x, z); this.obj(t, x, z, yaw + (t === 'o_cart' || t === 'o_cart2' || t === 'o_vending' ? Math.PI : 0)); }
      if (r() < (e.soi ? 0.5 : 0.34) && s > 18 && s < e.len - 18) { const v = r(), model = v < 0.13 ? 'bicycle' : v < 0.36 ? 'scooter' : v < 0.5 ? 'moto' : v < 0.68 ? 'hatch' : v < 0.82 ? 'sedan' : v < 0.93 ? 'pickup' : ['SUK', 'SIAM', 'SLM'].includes(D) ? 'sport' : 'van', o = e.w / 2 - (['bicycle', 'scooter', 'moto'].includes(model) ? 0.75 : 1.15), X = q.x + nx * o, Z = q.z + nz * o; if (!this.used.some(u => dist(u[0], u[1], X, Z) < 5.5) && !this.gen_cross(X, Z, e)) this.parking.push({ id: 'pk' + pid++, x: X, z: Z, yaw: Math.atan2(q.tx, q.tz) + (side < 0 ? Math.PI : 0), model, color: ['#e8e4da', '#2b2f36', '#a8323a', '#4f6f9a', '#c9ced0', '#e0a03c', '#5a8a72'][Math.floor(r() * 7)] }); }
    } }
    // สวนสาธารณะ
    for (const p of this.places) if (p.outdoor && p.area) { const [x0, z0, x1, z1] = p.area, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = LANDMARKS.find(l => dist(l.at[0], l.at[1], cx, cz) < 9), b: Box = { cx, cz, w: L?.size[0] ?? x1 - x0, d: L?.size[1] ?? z1 - z0, rot: (L?.r ?? 0) * Math.PI / 180, h: 0 }, O = (t: string, u: number, v: number, a = 0, solid = true) => { let [x, z] = toWorld(b, u, v); const wet = (m: number) => LANDMARK_SOLIDS.some(q => inBox(q, x, z, m)); if (wet(0.5)) { if (t === 'o_fountain') return; const l = Math.hypot(u, v) || 1, d = toWorld(b, u / l, v / l), dx = d[0] - b.cx, dz = d[1] - b.cz; for (let i = 0; i < 120 && wet(0.5); i++) { x += dx * 0.4; z += dz * 0.4; } if (t === 'o_pier') a = Math.atan2(u, v); } this.obj(t, x, z, b.rot + a, solid); }; this.lots.push(b); const W = b.w / 2, H = b.d / 2;
      if (p.id === 'beach') { for (let i = -4; i <= 4; i++) O(i % 2 ? 'o_bench' : 'o_pier', i * 11, 5, i % 2 ? 0 : 0); O('o_vending', 26, -5); O('o_yoga', -30, -3); O('o_jog', 0, -6); O('o_cart', 38, -5); continue; }
      if (p.id !== 'park_lum' && p.id !== 'park_ben') O('o_fountain', 0, 0); for (const [u, v, a] of [[-0.35, -0.3, 0], [0.35, -0.3, 0], [-0.35, 0.32, Math.PI], [0.35, 0.32, Math.PI], [-0.6, 0.05, Math.PI / 2], [0.6, 0.05, -Math.PI / 2]]) O('o_bench', u * W, v * H, a); O('o_yoga', -W * 0.7, -H * 0.62); O('o_yoga', W * 0.7, H * 0.62); O('o_jog', W * 0.1, H * 0.8); O('o_vending', -W * 0.15, H * 0.82); O('o_bin', W * 0.3, H * 0.84); if (p.id === 'park_lum' || p.id === 'park_ben' || p.id === 'park_bkj') { O('o_pier', W * 0.42, H * 0.12); O('o_pier', -W * 0.42, -H * 0.1); } }
  }
  private gen_cross(x: number, z: number, e: Edge) { const h = NET.nearest(x, z, q => q !== e); return !!h && h.d < h.e.w / 2 + 3 || !!NET.ringAt(x, z) || NET.crossings.some(c => dist(c.x, c.z, x, z) < 10); }
  pillars: P2[] = []; private byType = new Map<string, Place[]>();
  /** ผังภายในของอาคาร (มาจากข้อมูลหรือสร้างจาก seed) */
  private rooms = new Map<string, Interior>();
  /** ห้องของสถานที่ (บ้านซื้อขายใช้ของที่ผู้เล่นจัดเอง จึงไม่เติมให้) */
  interior(p: Place): Interior { const k = p.gen ? p.gen.kind : p.tpl!, sd = (p.gen?.seed ?? p.seed ?? p.id.length * 7 + p.id.charCodeAt(p.id.length - 1)) % 997, key = k + sd; let I = this.rooms.get(key); if (!I) { I = p.gen || !INTERIORS[k] ? genInterior(k, p.gen?.seed ?? p.seed ?? 1) : INTERIORS[k]; if (k !== 'toilet') I = splitBath(I, OBJS); if (!p.home && k !== 'guesthouse') I = dress(key, k, I, OBJS, sd); this.rooms.set(key, I); } return I; }
  objectsIn(placeId: string): WorldObj[] {
    const p = this.byId.get(placeId)!; if (!p.box) return []; const furn = p.type === 'home' ? this.g.furnOf(placeId) : [...this.interior(p).objects, ...(p.type === 'guesthouse' ? this.g.hotel.objects() : [])].map(([id, x, z, r]) => ({ id, x, z, r }));
    const I = this.interior(p), fix = I.bath ? bathObjects(I.w, I.bath).map(([id, x, z, r]) => ({ id, x, z, r })) : []; return [...furn, ...fix].map((f, i) => { if (!OBJS[f.id]) throw new Error('ไม่รู้จักเฟอร์นิเจอร์ ' + f.id); return { uid: 'i' + i, type: f.id, def: OBJS[f.id], x: f.x, z: f.z, r: f.r, outdoor: false }; });
  }
  isOpen(p: Place, t = this.g.s.time) { if (p.open === undefined) return true; const h = (t % 1440) / 60; return (h >= p.open && h < p.close!) || h + 24 < p.close!; }
  isSacred(x: number, z: number) { return this.sacred.some(b => inBox(b, x, z, 1)); }
  /** สถานที่ชนิดนี้ที่ใกล้ที่สุด (เฉพาะย่านที่ปลดล็อกแล้วถ้า open) */
  near(type: string, x: number, z: number, open = true, ok: (p: Place) => boolean = () => true): Place | null { let b: Place | null = null, bd = 1e9; if (!this.byType.size) for (const p of this.places) (this.byType.get(p.type) ?? this.byType.set(p.type, []).get(p.type)!).push(p); for (const p of this.byType.get(type) ?? []) if (!p.secret && (!open || this.unlocked(p.district)) && ok(p)) { const d = dist(p.door[0], p.door[1], x, z); if (d < bd) { bd = d; b = p; } } return b; }
  /** ดันวงกลมออกจากของแข็ง แม่น้ำ และย่านที่ล็อก คืนค่าว่าชนไหม */
  collide(pos: { x: number; z: number }, rad: number, old?: { x: number; z: number }): boolean {
    let hit = false; for (const b of this.cells.get(ck(pos.x, pos.z)) ?? []) { let [u, v] = loc(b, pos.x, pos.z); const W = b.w / 2, D = b.d / 2, nu = clamp(u, -W, W), nv = clamp(v, -D, D), du = u - nu, dv = v - nv, d2 = du * du + dv * dv; if (d2 >= rad * rad) continue; hit = true; if (d2 > 1e-6) { const d = Math.sqrt(d2); u = nu + du / d * rad; v = nv + dv / d * rad; } else { const l = u + W, r = W - u, t = v + D, m = D - v, k = Math.min(l, r, t, m); if (k === l) u = -W - rad; else if (k === r) u = W + rad; else if (k === t) v = -D - rad; else v = D + rad; } [pos.x, pos.z] = toWorld(b, u, v); }
    const rd = riverD(pos.x, pos.z), edge = RIVER_W / 2 + 0.6 + rad; if (rd < edge + 16) { const b = NET.onBridge(pos.x, pos.z), lim = b ? b.w / 2 + 1.9 - rad : 0, on = b && b.d < b.w / 2 + 2.6, was = old ? NET.heightAt(old.x, old.z) > 0.7 : false; if (b && (on || was) && (rd < edge || NET.bridgeH(rd) > 0.5)) { if (b.d > lim) { const k = lim / b.d; pos.x = b.x + (pos.x - b.x) * k; pos.z = b.z + (pos.z - b.z) * k; hit = true; } } else if (rd < edge) { const gx = riverD(pos.x + 0.5, pos.z) - riverD(pos.x - 0.5, pos.z), gz = riverD(pos.x, pos.z + 0.5) - riverD(pos.x, pos.z - 0.5), l = Math.hypot(gx, gz) || 1; pos.x += gx / l * (edge - rd); pos.z += gz / l * (edge - rd); hit = true; } }
    if (old && this.g.s) { const z = this.districtAt(pos.x, pos.z); if (!this.unlocked(z) && this.unlocked(this.districtAt(old.x, old.z))) { pos.x = old.x; pos.z = old.z; this.g.bus.emit('gate', z); hit = true; } }
    const X = clamp(pos.x, -30, 1830), Z = clamp(pos.z, -290, 1420); if (X !== pos.x || Z !== pos.z) { pos.x = X; pos.z = Z; hit = true; } return hit;
  }
  /** เส้นทางเดินเท้าเลียบทางเท้า */
  walkPath(ax: number, az: number, bx: number, bz: number): P2[] {
    const p = this.sidewalk(ax, az, bx, bz), A = this.precinct(ax, az), B = this.precinct(bx, bz); if (B && p.length > 1) { const l = p[p.length - 2]; p.splice(p.length - 1, 1, ...this.cached(l[0], l[1], bx, bz)); } else if (B) return this.cached(ax, az, bx, bz); if (A && p.length > 1) p.splice(0, 1, ...this.cached(ax, az, p[0][0], p[0][1])); return p;
  }
  /** อยู่ในเขตแลนด์มาร์กที่มีกำแพงหรือของแข็ง ต้องหาทางเดินอ้อมจริง */
  private precinct(x: number, z: number) { for (const l of LANDMARKS) if (Math.abs(l.at[0] - x) + Math.abs(l.at[1] - z) < l.size[0] + l.size[1] && inBox({ cx: l.at[0], cz: l.at[1], w: l.size[0], d: l.size[1], rot: l.r * Math.PI / 180, h: 1 }, x, z)) return true; return false; }
  private legs = new Map<string, P2[]>();
  private cached(ax: number, az: number, bx: number, bz: number): P2[] { const k = [ax, az, bx, bz].map(v => Math.round(v / 2)).join(); let p = this.legs.get(k); if (!p) { if (this.legs.size > 400) this.legs.clear(); p = dist(ax, az, bx, bz) < 130 ? this.footPath(ax, az, bx, bz) ?? [[bx, bz]] : [[bx, bz]]; this.legs.set(k, p); } return p.map(q => [q[0], q[1]] as P2); }
  /** เดินตรงได้ไหม ไม่ชนของแข็งและไม่ข้ามขั้นสูงเกินก้าว */
  clear(x0: number, z0: number, x1: number, z1: number, rad = 0.4, also?: (q: { x: number; z: number }) => boolean) { const l = dist(x0, z0, x1, z1), n = Math.ceil(l / 0.5); let o = { x: x0, z: z0 }; for (let i = 1; i <= n; i++) { const X = x0 + (x1 - x0) * i / n, Z = z0 + (z1 - z0) * i / n, q = { x: X, z: Z }; if (climb({ ...q }, o)) return false; if (i < n && this.collide(q, rad) || also?.({ x: X, z: Z })) return false; o = { x: X, z: Z }; } return true; }
  /** หาทางเดินละเอียดรอบกำแพง เจดีย์ และบันได (กริด A* เฉพาะบริเวณ) */
  footPath(ax: number, az: number, bx: number, bz: number, also?: (q: { x: number; z: number }) => boolean): P2[] | null {
    const C = 0.8, M = 16, x0 = Math.min(ax, bx) - M, z0 = Math.min(az, bz) - M, W = Math.ceil((Math.max(ax, bx) + M - x0) / C), D = Math.ceil((Math.max(az, bz) + M - z0) / C), n = W * D; if (n > 60000) return null; const st = new Int8Array(n), H = new Float32Array(n), X = (i: number) => x0 + (i % W + 0.5) * C, Z = (i: number) => z0 + ((i / W | 0) + 0.5) * C;
    const free = (i: number) => { if (!st[i]) { const q = { x: X(i), z: Z(i) }; st[i] = this.collide(q, 0.42) || also?.({ x: X(i), z: Z(i) }) ? 2 : NET.clearance(X(i), Z(i)) < 0 ? 3 : 1; H[i] = reliefAt(X(i), Z(i)); } return st[i] !== 2; };
    const near = (x: number, z: number) => { const a = Math.floor((x - x0) / C), b = Math.floor((z - z0) / C), h = reliefAt(x, z); let k = -1, kd = 1e9; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const m = (b + j) * W + a + i; if (a + i < 0 || b + j < 0 || a + i >= W || b + j >= D || !free(m)) continue; const d = dist(X(m), Z(m), x, z) + Math.abs(H[m] - h) * 3; if (d < kd) { kd = d; k = m; } } return k; };
    const s = near(ax, az), t = near(bx, bz); if (s < 0 || t < 0) return null; const G = new Float32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), hp: number[] = [], hf: number[] = []; const push = (f: number, m: number) => { let i = hp.length; hp.push(m); hf.push(f); while (i) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; [hf[p], hf[i]] = [hf[i], hf[p]]; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } }, pop = () => { const r = hp[0], m = hp.pop()!, f = hf.pop()!; if (hp.length) { hp[0] = m; hf[0] = f; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= hp.length) break; if (c + 1 < hp.length && hf[c + 1] < hf[c]) c++; if (hf[c] >= hf[i]) break; [hf[c], hf[i]] = [hf[i], hf[c]]; [hp[c], hp[i]] = [hp[i], hp[c]]; i = c; } } return r; };
    G[s] = 0; push(0, s); const tx = t % W, tz = t / W | 0, done = new Uint8Array(n); while (hp.length) { const c = pop(); if (c === t) break; if (done[c]) continue; done[c] = 1; const x = c % W, y = c / W | 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const i = x + a, j = y + b; if (i < 0 || j < 0 || i >= W || j >= D) continue; const m = j * W + i; if (done[m] || !free(m) || a && b && (!free(y * W + i) || !free(j * W + x))) continue; const dh = H[m] - H[c]; if (dh > 0.72 || dh < -1) continue; const g = G[c] + (a && b ? 1.414 : 1) * (st[m] === 3 ? 1.5 : 1); if (g < G[m]) { G[m] = g; from[m] = c; push(g + Math.hypot(i - tx, j - tz), m); } } }
    if (t !== s && from[t] < 0) return null; const p: P2[] = []; for (let c = t; c !== s && c >= 0; c = from[c]) p.unshift([X(c), Z(c)]); const o: P2[] = []; let c: P2 = [ax, az]; for (let i = 0; i < p.length; i++) if (i === p.length - 1 || !this.clear(c[0], c[1], p[i + 1][0], p[i + 1][1], 0.4, also)) { o.push(p[i]); c = p[i]; } o.push([bx, bz]); return o;
  }
  private sidewalk(ax: number, az: number, bx: number, bz: number): P2[] {
    if (dist(ax, az, bx, bz) < 12) return [[bx, bz]]; const c = NET.centre(ax, az, bx, bz, e => (e.bridge ? 1.2 : 1)); if (c.pts.length < 2) return [[bx, bz]]; const p0 = c.pts[0], p1 = c.pts[1], side = (ax - p0[0]) * (p1[1] - p0[1]) - (az - p0[1]) * (p1[0] - p0[0]) >= 0 ? 1 : -1; const o = NET.offset(c, w => side * (w / 2 + (w < 8 ? 0.8 : 1.9)), side > 0 ? 8 : 0); o.push([bx, bz]); return o;
  }
  /** เส้นทางรถ ชิดซ้ายตามถนนไทย */
  drivePath(ax: number, az: number, bx: number, bz: number, lane = 1): P2[] { return NET.offset(NET.centre(ax, az, bx, bz, e => (e.soi ? 2.2 : 24 / (e.w + 8))), w => laneOf(w) * lane, 1); }
  pathLen(p: P2[]) { let d = 0; for (let i = 1; i < p.length; i++) d += dist(p[i][0], p[i][1], p[i - 1][0], p[i - 1][1]); return d; }
  nearestStop(x: number, z: number) { let b = 0, bd = 1e9; STOP_AT.forEach((s, i) => { const d = dist(x, z, s.x, s.z); if (d < bd) { bd = d; b = i; } }); return b; }
}
export const laneOf = (w: number) => (w < 8 ? 1.7 : w < 13 ? w / 4 : w / 4 + 0.35);
