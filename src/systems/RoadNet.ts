/** โครงข่ายถนนโค้ง: สร้างครั้งเดียวแบบคงที่ หาทาง A*, ออฟเซ็ตเลน, ความสูงสะพาน, ระยะจากแม่น้ำ — ไม่มี three.js */
import { BTS, LANDMARKS, NODES, RAIL, RIVER, RIVER_W, ROADS, type P2 } from '../data/bangkok';
import { clamp, seeded } from '../core/util';
export interface Node { id: string; x: number; z: number; ring: number; e: Edge[]; r: number }
export interface Edge { i: number; a: Node; b: Node; name: string; w: number; pts: P2[]; cum: number[]; len: number; bridge: boolean; soi: boolean }
export interface Hit { e: Edge; s: number; d: number; x: number; z: number; tx: number; tz: number; side: 1 | -1 }
const RINGS: Record<string, number> = { VM: 25, DM: 20, WWY: 21, GS: 16 };
export function catmull(p: P2[], step = 7): P2[] {
  const o: P2[] = []; for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? [2 * p[i][0] - p[i + 1][0], 2 * p[i][1] - p[i + 1][1]], b = p[i], c = p[i + 1], d = p[i + 2] ?? [2 * c[0] - b[0], 2 * c[1] - b[1]], L = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); o.push([f(0), f(1)]); }
  } o.push([...p[p.length - 1]] as P2); return o;
}
export const RIVER_PTS = catmull(RIVER, 14);
const CELL = 40, key = (x: number, z: number) => (Math.floor(x / CELL) + 500) * 2000 + Math.floor(z / CELL) + 500;
const rg = new Map<number, number[]>(); RIVER_PTS.forEach((p, i) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const k = key(p[0] + a * CELL, p[1] + b * CELL); let l = rg.get(k); if (!l) rg.set(k, l = []); l.push(i); } });
const segD = (x: number, z: number, a: P2, b: P2) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return { t, d: Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }; };
/** ระยะจากกลางแม่น้ำ (จำกัดที่ 200) */
export function riverD(x: number, z: number) { let m = 200; for (const i of rg.get(key(x, z)) ?? []) if (i < RIVER_PTS.length - 1) m = Math.min(m, segD(x, z, RIVER_PTS[i], RIVER_PTS[i + 1]).d); return m; }
/** ฝั่งธนฯ = ตะวันตก/ใต้ของแม่น้ำ */
export function westBank(x: number, z: number) { let bi = 0, bd = 1e9; for (let i = 0; i < RIVER_PTS.length - 1; i++) { const d = segD(x, z, RIVER_PTS[i], RIVER_PTS[i + 1]).d; if (d < bd) { bd = d; bi = i; } } const a = RIVER_PTS[bi], b = RIVER_PTS[bi + 1]; return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0; }

let ringCache: Node[] | null = null;
export class RoadNet {
  nodes = new Map<string, Node>(); edges: Edge[] = []; private grid = new Map<number, [Edge, number][]>(); rail: { pts: P2[]; cum: number[]; len: number }; bts: { id: string; name: string; color: string; pts: P2[]; cum: number[]; len: number; st: { name: string; s: number; x: number; z: number; tx: number; tz: number }[] }[] = []; crossings: { x: number; z: number; s: number }[] = [];
  constructor() {
    for (const k in NODES) this.nodes.set(k, { id: k, x: NODES[k][0], z: NODES[k][1], ring: RINGS[k] ?? 0, e: [], r: 0 });
    for (const [name, w, pts] of ROADS) {
      const P = pts.map(p => (typeof p === 'string' ? NODES[p] : p)), at = pts.map((p, i) => (typeof p === 'string' ? i : -1)).filter(i => i >= 0), full = this.seg(P);
      for (let k = 0; k < at.length - 1; k++) { const o: P2[] = []; for (let i = at[k]; i < at[k + 1]; i++) o.push(...full[i]); o.push([...P[at[k + 1]]] as P2); this.edge(pts[at[k]] as string, pts[at[k + 1]] as string, name, w, o, name.startsWith('สะพาน')); }
    }
    this.rail = this.line(catmull(RAIL.pts, 6)); this.sois(); this.index(); ringCache = null;
    for (const L of BTS) { const pts: P2[] = [], at: Record<string, number> = {}; for (let i = 0; i < L.nodes.length - 1; i++) { const e = this.chain(L.nodes[i], L.nodes[i + 1]); at[L.nodes[i]] = pts.length; pts.push(...e.slice(0, -1)); } at[L.nodes[L.nodes.length - 1]] = pts.length; const z = this.nodes.get(L.nodes[L.nodes.length - 1])!; pts.push([z.x, z.z]);
      const sm = this.smooth(this.detour(pts), 3), l = this.line(sm); this.bts.push({ id: L.id, name: L.name, color: L.color, ...l, st: L.st.map(([name, a, b, t]) => { const s = l.cum[at[a]] + (l.cum[at[b]] - l.cum[at[a]]) * t, q = this.along(l, s); return { name, s, x: q.x, z: q.z, tx: q.tx, tz: q.tz }; }) }); }
    for (const e of this.edges) for (let i = 1; i < e.pts.length; i++) for (let j = 1; j < this.rail.pts.length; j++) { const q = isect(e.pts[i - 1], e.pts[i], this.rail.pts[j - 1], this.rail.pts[j]); if (q) this.crossings.push({ x: q[0], z: q[1], s: this.rail.cum[j] }); }
    for (const n of this.nodes.values()) n.r = n.ring ? n.ring + 7 : Math.max(5, ...n.e.map(e => e.w / 2)) + 1.5;
  }
  private seg(P: P2[]): P2[][] { const o: P2[][] = []; for (let i = 0; i < P.length - 1; i++) { const a = P[i - 1] ?? [2 * P[i][0] - P[i + 1][0], 2 * P[i][1] - P[i + 1][1]], d = P[i + 2] ?? [2 * P[i + 1][0] - P[i][0], 2 * P[i + 1][1] - P[i][1]], n = Math.max(2, Math.round(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) / 7)), l: P2[] = []; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (j: 0 | 1) => 0.5 * (2 * P[i][j] + (P[i + 1][j] - a[j]) * t + (2 * a[j] - 5 * P[i][j] + 4 * P[i + 1][j] - d[j]) * t2 + (3 * P[i][j] - a[j] - 3 * P[i + 1][j] + d[j]) * t3); l.push([f(0), f(1)]); } o.push(l); } return o; }
  line(pts: P2[]) { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum[cum.length - 1] }; }
  /** เบี่ยงรางลอยฟ้าไม่ให้ทะลุอนุสาวรีย์กลางวงเวียน */
  private detour(p: P2[]): P2[] { return p.map((q, i) => { for (const n of RINGN(this)) { const d = Math.hypot(q[0] - n.x, q[1] - n.z), R = n.ring + 5; if (d >= R) continue; const a = p[Math.max(0, i - 3)], b = p[Math.min(p.length - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, k = Math.sqrt(R * R - d * d); if (i > p.length - 3) return q; return [q[0] + nx * k, q[1] + nz * k] as P2; } return q; }); }
  private smooth(p: P2[], n: number) { let q = p; for (let k = 0; k < n; k++) q = q.map((v, i) => (i && i < q.length - 1 ? [(q[i - 1][0] + v[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + v[1] * 2 + q[i + 1][1]) / 4] : v) as P2); return q; }
  private edge(a: string, b: string, name: string, w: number, pts: P2[], bridge = false, soi = false) { const A = this.nodes.get(a)!, B = this.nodes.get(b)!; if (!A || !B) throw new Error('แยก ' + a + ' ' + b); const l = this.line(pts), e: Edge = { i: this.edges.length, a: A, b: B, name, w, ...l, bridge, soi }; this.edges.push(e); A.e.push(e); B.e.push(e); return e; }
  /** จุดกลางถนนจากแยกหนึ่งไปอีกแยก (ผ่านแยกย่อยของซอยได้) */
  private chain(a: string, b: string): P2[] { const ns = this.route(this.nodes.get(a)!, this.nodes.get(b)!, e => (e.soi ? 5 : 1)); if (!ns) throw new Error('ไม่มีทาง ' + a + b); const o: P2[] = []; for (const { e, fwd } of ns) o.push(...(fwd ? e.pts : [...e.pts].reverse()).slice(0, -1)); const B = this.nodes.get(b)!; o.push([B.x, B.z]); return o; }
  // ── ซอย ──
  private sois() {
    const r = seeded(505), all: { p: P2; w: number }[] = []; const add = (e: Edge) => e.pts.forEach(p => all.push({ p, w: e.w })); this.edges.forEach(add); const land = LANDMARKS.map(l => ({ ...l, R: Math.hypot(l.size[0], l.size[1]) / 2 })), clear = (x: number, z: number, m: number) => riverD(x, z) > RIVER_W / 2 + 22 && !land.some(l => { const a = l.r * Math.PI / 180, dx = x - l.at[0], dz = z - l.at[1], lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a); return Math.abs(lx) < l.size[0] / 2 + m && Math.abs(lz) < l.size[1] / 2 + m; }) && !this.rail.pts.some(p => Math.hypot(p[0] - x, p[1] - z) < m + 6);
    let n = 0; const mains = [...this.edges].filter(e => !e.bridge); for (const [gap, jit] of [[62, 14], [40, 30], [34, 40]]) for (const e0 of mains) for (const side of [1, -1]) {
      const cnt = Math.floor((e0.len - 50) / gap); for (let c = 0; c < cnt; c++) {
        const s0 = 44 + (e0.len - 88) * (cnt === 1 ? 0.5 : c / (cnt - 1)) + (r() - 0.5) * jit, q = this.along(e0, s0), bend = (r() - 0.5) * 0.012; let ang = Math.atan2(-q.tz * side, q.tx * side) + (r() - 0.5) * 0.25; const pts: P2[] = [[q.x, q.z]]; let x = q.x, z = q.z, end: { e: Edge; s: number; x: number; z: number } | null = null, ok = true;
        for (let k = 0; k < 24; k++) {
          x += Math.sin(ang) * 6; z += Math.cos(ang) * 6; ang += bend * 6; const far = k * 6 + 6 > e0.w / 2 + 14; if (!clear(x, z, 7)) { ok = k > 7; break; }
          if (far) { let hit = false, near = false; for (const o of all) { const d = Math.hypot(o.p[0] - x, o.p[1] - z); if (d < o.w / 2 + 5) hit = true; else if (d < o.w / 2 + 19) near = true; } if (hit) { const h = this.scan(x, z); if (h && Math.abs(h.tx * Math.sin(ang) + h.tz * Math.cos(ang)) < 0.8 && h.s > 14 && h.s < h.e.len - 16 && !h.e.bridge) { end = h; pts.push([h.x, h.z]); } else ok = false; break; } if (near && k > 14 && r() < 0.05) break; }
          pts.push([x, z]);
        }
        const len = pts.length * 6; if (!ok || len < 42) continue; if (!end) { while (pts.length > 4 && all.some(o => Math.hypot(o.p[0] - pts[pts.length - 1][0], o.p[1] - pts[pts.length - 1][1]) < o.w / 2 + 20 && Math.hypot(o.p[0] - pts[0][0], o.p[1] - pts[0][1]) > 26)) pts.pop(); if (pts.length < 8) continue; }
        // กันซอยขนานชิดกัน
        const mid = pts[Math.floor(pts.length / 2)], q1 = pts[Math.floor(pts.length / 4)]; if ([mid, q1].some(m => all.some(o => Math.hypot(o.p[0] - m[0], o.p[1] - m[1]) < o.w / 2 + 19.5))) continue;
        const cur = this.scan(q.x, q.z)!; if (cur.s < 15 || cur.s > cur.e.len - 15) continue; const A = this.split(cur.e, cur.s, 'q' + n + 'a'); let B: Node; if (end) { const h = this.scan(end.x, end.z)!; if (h.s < 12 || h.s > h.e.len - 12) B = h.s < h.e.len / 2 ? h.e.a : h.e.b; else B = this.split(h.e, h.s, 'q' + n + 'b'); pts[pts.length - 1] = [B.x, B.z]; } else { const p = pts[pts.length - 1]; B = { id: 'q' + n + 'b', x: p[0], z: p[1], ring: 0, e: [], r: 0 }; this.nodes.set(B.id, B); }
        if (A === B) continue; pts[0] = [A.x, A.z]; const e = this.edge(A.id, B.id, e0.name.replace('ถนน', 'ซอย') + ' ' + (1 + (n % 60)), 7.4, pts, false, true); add(e); n++;
      }
    }
    this.edges = this.edges.filter(e => e.len > 0.1); this.edges.forEach((e, i) => (e.i = i));
  }
  private scan(x: number, z: number) { let b: { e: Edge; s: number; x: number; z: number; tx: number; tz: number } | null = null, bd = 1e9; for (const e of this.edges) { for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], c = e.pts[i]; if (Math.abs(a[0] - x) > 30 || Math.abs(a[1] - z) > 30) continue; const h = segD(x, z, a, c); if (h.d < bd) { bd = h.d; const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; b = { e, s: e.cum[i - 1] + l * h.t, x: a[0] + (c[0] - a[0]) * h.t, z: a[1] + (c[1] - a[1]) * h.t, tx: (c[0] - a[0]) / l, tz: (c[1] - a[1]) / l }; } } } return b; }
  private split(e: Edge, s: number, id: string): Node {
    const q = this.along(e, s), n: Node = { id, x: q.x, z: q.z, ring: 0, e: [], r: 0 }; this.nodes.set(id, n); const p1 = e.pts.filter((_, i) => e.cum[i] < s - 1), p2 = e.pts.filter((_, i) => e.cum[i] > s + 1); p1.push([q.x, q.z]); p2.unshift([q.x, q.z]); const b = e.b; b.e.splice(b.e.indexOf(e), 1); const l1 = this.line(p1); e.pts = l1.pts; e.cum = l1.cum; e.len = l1.len; e.b = n; n.e.push(e); const l2 = this.line(p2), f: Edge = { ...e, ...l2, i: this.edges.length, a: n, b }; this.edges.push(f); n.e.push(f); b.e.push(f); return n;
  }
  private index() { for (const e of this.edges) for (let i = 1; i < e.pts.length; i++) { const seen = new Set<number>(), a = e.pts[i - 1], b = e.pts[i]; for (const p of [a, b]) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) { const k = key(p[0] + x * CELL, p[1] + z * CELL); if (seen.has(k)) continue; seen.add(k); (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push([e, i]); } } }
  along(l: { pts: P2[]; cum: number[]; len: number }, s: number) { s = clamp(s, 0, l.len); let lo = 0, hi = l.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (l.cum[m] <= s) lo = m; else hi = m; } const a = l.pts[lo], b = l.pts[hi], L = l.cum[hi] - l.cum[lo] || 1, t = (s - l.cum[lo]) / L; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx: (b[0] - a[0]) / L, tz: (b[1] - a[1]) / L }; }
  /** ถนนที่ใกล้ที่สุด; side = +1 เมื่ออยู่ทางซ้ายของทิศ a→b */
  nearest(x: number, z: number, ok: (e: Edge) => boolean = () => true): Hit | null {
    let b: Hit | null = null; const chk = (e: Edge, i: number) => { if (!ok(e)) return; const a = e.pts[i - 1], c = e.pts[i], h = segD(x, z, a, c); if (!b || h.d < b.d) { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l, px = a[0] + (c[0] - a[0]) * h.t, pz = a[1] + (c[1] - a[1]) * h.t; b = { e, s: e.cum[i - 1] + l * h.t, d: h.d, x: px, z: pz, tx, tz, side: (x - px) * tz - (z - pz) * tx >= 0 ? 1 : -1 }; } };
    for (const [e, i] of this.grid.get(key(x, z)) ?? []) chk(e, i); if (b) return b; for (const e of this.edges) for (let i = 1; i < e.pts.length; i += 1) chk(e, i); return b;
  }
  /** ระยะถึงผิวถนนที่ใกล้ที่สุด (ติดลบ = อยู่บนถนน) เฉพาะใน ~40 ม. */
  clearance(x: number, z: number) { let m = 60; for (const [e, i] of this.grid.get(key(x, z)) ?? []) m = Math.min(m, segD(x, z, e.pts[i - 1], e.pts[i]).d - e.w / 2); for (const n of RINGN(this)) m = Math.min(m, Math.abs(Math.hypot(n.x - x, n.z - z) - n.ring) - 6.5); return m; }
  bridgeH(d: number) { const t = clamp((RIVER_W / 2 + 27 - d) / (RIVER_W / 2 + 10), 0, 1); return 5.4 * t * t * (3 - 2 * t); }
  heightAt(x: number, z: number) { const d = riverD(x, z); if (d > RIVER_W / 2 + 27) return 0; for (const [e, i] of this.grid.get(key(x, z)) ?? []) if (e.bridge && segD(x, z, e.pts[i - 1], e.pts[i]).d < e.w / 2 + 2.3) return this.bridgeH(d); return 0; }
  onBridge(x: number, z: number) { let b: { d: number; w: number; x: number; z: number } | null = null; for (const [e, i] of this.grid.get(key(x, z)) ?? []) if (e.bridge) { const a = e.pts[i - 1], c = e.pts[i], h = segD(x, z, a, c); if (!b || h.d < b.d) b = { d: h.d, w: e.w, x: a[0] + (c[0] - a[0]) * h.t, z: a[1] + (c[1] - a[1]) * h.t }; } return b; }
  route(A: Node, B: Node, cost: (e: Edge) => number = () => 1): { e: Edge; fwd: boolean }[] | null {
    if (A === B) return []; const G = new Map<Node, number>([[A, 0]]), from = new Map<Node, { n: Node; e: Edge }>(), open: [number, Node][] = [[0, A]], done = new Set<Node>(); while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i; const n = open.splice(k, 1)[0][1]; if (n === B) break; if (done.has(n)) continue; done.add(n); for (const e of n.e) { const m = e.a === n ? e.b : e.a, g = G.get(n)! + e.len * cost(e); if (g < (G.get(m) ?? 1e9)) { G.set(m, g); from.set(m, { n, e }); open.push([g + Math.hypot(m.x - B.x, m.z - B.z), m]); } } }
    if (!from.has(B)) return null; const o: { e: Edge; fwd: boolean }[] = []; let c = B; while (c !== A) { const f = from.get(c)!; o.unshift({ e: f.e, fwd: f.e.b === c }); c = f.n; } return o;
  }
  /** เส้นกลางถนนจากพิกัดหนึ่งไปอีกพิกัด */
  centre(ax: number, az: number, bx: number, bz: number, cost: (e: Edge) => number): { pts: P2[]; w: number[] } {
    const h = this.nearest(ax, az)!, k = this.nearest(bx, bz)!, sub = (e: Edge, s0: number, s1: number) => { const o: P2[] = [], f = s1 >= s0, a = this.along(e, s0), b = this.along(e, s1); o.push([a.x, a.z]); const m = e.pts.filter((_, i) => e.cum[i] > Math.min(s0, s1) + 0.5 && e.cum[i] < Math.max(s0, s1) - 0.5); o.push(...(f ? m : m.reverse())); o.push([b.x, b.z]); return o; };
    if (h.e === k.e) { const pts = sub(h.e, h.s, k.s); return { pts, w: pts.map(() => h.e.w) }; }
    let best: { c: number; r: { e: Edge; fwd: boolean }[]; a: Node; b: Node } | null = null; for (const a of [h.e.a, h.e.b]) for (const b of [k.e.a, k.e.b]) { const r = this.route(a, b, cost); if (!r) continue; const c = (a === h.e.a ? h.s : h.e.len - h.s) * cost(h.e) + r.reduce((t, q) => t + q.e.len * cost(q.e), 0) + (b === k.e.a ? k.s : k.e.len - k.s) * cost(k.e); if (!best || c < best.c) best = { c, r, a, b }; }
    if (!best) return { pts: [[ax, az], [bx, bz]], w: [8, 8] }; const pts: P2[] = [], w: number[] = [], put = (l: P2[], W: number) => { for (const p of l) { const q = pts[pts.length - 1]; if (q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.8) { w[w.length - 1] = Math.max(W, w[w.length - 1]); continue; } pts.push(p); w.push(W); } };
    put(sub(h.e, h.s, best.a === h.e.a ? 0 : h.e.len), h.e.w); for (const { e, fwd } of best.r) put(fwd ? e.pts : [...e.pts].reverse(), e.w); put(sub(k.e, best.b === k.e.a ? 0 : k.e.len, k.s), k.e.w); return { pts, w };
  }
  /** ออฟเซ็ตไปทางซ้ายของทิศวิ่ง และอ้อมวงเวียนตามเข็มนาฬิกา */
  offset(c: { pts: P2[]; w: number[] }, off: (w: number) => number, ring = 0): P2[] {
    const n = c.pts.length; if (n < 2) return c.pts; const o: P2[] = []; for (let i = 0; i < n; i++) { const p = c.pts[i], a = c.pts[Math.max(0, i - 1)], b = c.pts[Math.min(n - 1, i + 1)]; let nx = 0, nz = 0, m = 0; for (const [u, v] of [[a, p], [p, b]] as [P2, P2][]) { const dx = v[0] - u[0], dz = v[1] - u[1], l = Math.hypot(dx, dz); if (l < 0.01) continue; nx += dz / l; nz -= dx / l; m++; } const l = Math.hypot(nx, nz) || 1, k = clamp(m / l, 1, 1.5), f = off(c.w[i]); o.push([p[0] + nx / l * f * k, p[1] + nz / l * f * k]); }
    if (!ring) return this.tidy(o); const q: P2[] = []; for (let i = 0; i < o.length; i++) { const R = this.ringAt(c.pts[i][0], c.pts[i][1]); if (!R) { q.push(o[i]); continue; } let j = i; while (j + 1 < o.length && this.ringAt(c.pts[j + 1][0], c.pts[j + 1][1]) === R) j++; const s = q[q.length - 1] ?? o[i], e = o[Math.min(o.length - 1, j + 1)], a0 = Math.atan2(s[1] - R.z, s[0] - R.x); let a1 = Math.atan2(e[1] - R.z, e[0] - R.x); while (a1 < a0 + 0.15) a1 += Math.PI * 2; if (j === o.length - 1 && i === 0) return o; const rr = R.ring + ring, N = Math.max(1, Math.ceil((a1 - a0) / 0.32)); for (let t = 0; t <= N; t++) { const a = a0 + (a1 - a0) * t / N; q.push([R.x + Math.cos(a) * rr, R.z + Math.sin(a) * rr]); } i = j; } return this.tidy(q);
  }
  ringAt(x: number, z: number): Node | null { for (const n of RINGN(this)) if (Math.hypot(n.x - x, n.z - z) < n.ring + 5) return n; return null; }
  private tidy(p: P2[]) { return p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.4); }
}
const RINGN = (n: RoadNet) => (ringCache ??= [...n.nodes.values()].filter(q => q.ring));
function isect(a: P2, b: P2, c: P2, d: P2): P2 | null { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], q = r[0] * s[1] - r[1] * s[0]; if (Math.abs(q) < 1e-9) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / q, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / q; return t >= 0 && t < 1 && u >= 0 && u < 1 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null; }
export const NET = new RoadNet();
