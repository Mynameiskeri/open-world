/** รถไฟฟ้า BTS และรถไฟชานเมือง: ขบวนวิ่งตามรางจริง ขึ้นลงได้ทุกสถานี */
import type { Game } from '../core/Game';
import { clamp, dist } from '../core/util';
import type { P2 } from '../data/bangkok';
import { NET } from './RoadNet';
export const BTS_Y = 9.7;
export interface Train { line: number; s: number; dir: 1 | -1; v: number; dwell: number; next: number; x: number; z: number; yaw: number }
export interface Station { name: string; line: number; i: number; x: number; z: number; locked: boolean }
export const SRT_ST: [string, number][] = [['หัวลำโพง', 0.03], ['ยมราช', 0.44], ['สามเสน', 0.74], ['กรุงเทพอภิวัฒน์', 0.97]];
export class TransitManager {
  trains: Train[] = [];
  constructor(private g: Game) { NET.bts.forEach((L, k) => { for (let i = 0; i < 3; i++) this.trains.push({ line: k, s: L.len * (0.1 + i * 0.36), dir: i % 2 ? -1 : 1, v: 0, dwell: 0, next: -1, x: 0, z: 0, yaw: 0 }); }); this.trains.push({ line: -1, s: 60, dir: 1, v: 0, dwell: 0, next: -1, x: 0, z: 0, yaw: 0 }); }
  track(line: number) { return line < 0 ? NET.rail : NET.bts[line]; }
  private stops(line: number) { return line < 0 ? SRT_ST.map(s => s[1] * NET.rail.len) : NET.bts[line].st.map(s => s.s); }
  update(m: number) {
    m = Math.min(m, 3); for (const t of this.trains) { const L = this.track(t.line); if (t.dwell > 0) { t.dwell -= m; t.v = 0; } else {
      const S = this.stops(t.line); let tgt = t.dir > 0 ? L.len - 22 : 22, k = -1; S.forEach((s, i) => { const f = (s - t.s) * t.dir; if (f > 0.5 && f < (tgt - t.s) * t.dir + 20 && i !== t.next) { tgt = clamp(s, 22, L.len - 22); k = i; } }); const f = (tgt - t.s) * t.dir, top = Math.min(t.line < 0 ? 17 : 22, 1.2 + Math.max(0, f) * 0.6); t.v += clamp(top - t.v, -14 * m, 5 * m); t.s += t.dir * Math.min(t.v * m, Math.max(0, f)); if (f < 0.6) { t.dwell = 7; t.next = k; if (k < 0 || (t.dir > 0 ? L.len - t.s < 26 : t.s < 26)) { t.dir = -t.dir as 1 | -1; } } }
      const q = NET.along(L, t.s); t.x = q.x; t.z = q.z; t.yaw = Math.atan2(q.tx * t.dir, q.tz * t.dir); }
    const T = this.trains[this.trains.length - 1], p = this.g.s.player; if (T.v > 5 && !p.place && !this.g.traffic.ride && NET.nearest(p.x, p.z)) for (let k = -20; k <= 20; k += 5) { const q = NET.along(NET.rail, T.s + k); if (dist(q.x, q.z, p.x, p.z) < 2.2) { this.g.combat.runOver(T.v * 1.6, Math.sin(T.yaw), Math.cos(T.yaw)); break; } }
  }
  /** เครื่องกั้นทางรถไฟลงอยู่ไหม */
  closed(i: number) { const T = this.trains[this.trains.length - 1]; if (T.dwell > 1.5) return false; const c = NET.crossings[i], f = (c.s - T.s) * T.dir; return f > -26 && f < 70; }
  stations(kind: 'bts' | 'srt'): Station[] { const o: Station[] = []; if (kind === 'srt') SRT_ST.forEach(([name, t], i) => { const q = NET.along(NET.rail, NET.rail.len * t); o.push({ name, line: -1, i, x: q.x, z: q.z, locked: !this.g.world.unlocked(this.g.world.districtAt(q.x, q.z)) }); }); else NET.bts.forEach((L, k) => L.st.forEach((s, i) => { if (k === 1 && s.name === 'สยาม') return; o.push({ name: s.name, line: k, i, x: s.x, z: s.z, locked: !this.g.world.unlocked(this.g.world.districtAt(s.x, s.z)) }); })); return o; }
  here(kind: 'bts' | 'srt') { const [x, z] = this.g.traffic.pos(); return this.stations(kind).map(s => ({ s, d: dist(s.x, s.z, x, z) })).sort((a, b) => a.d - b.d)[0].s; }
  fare(kind: 'bts' | 'srt', a: Station, b: Station) { return kind === 'srt' ? 5 + Math.abs(a.i - b.i) * 3 : clamp(17 + Math.round(dist(a.x, a.z, b.x, b.z) / 40), 17, 62); }
  /** ทางลงที่ใกล้สถานี */
  exit(b: Station): P2 { const o = this.g.world.outdoor.filter(o => (o.type === 'o_bts' || o.type === 'o_srt') && o.ref === b.name).sort((p, q) => dist(p.x, p.z, b.x, b.z) - dist(q.x, q.z, b.x, b.z))[0]; if (!o) return [b.x + 8, b.z]; const a = o.r * Math.PI / 180, k = o.def.dist ?? 2; return [o.x + Math.sin(a) * k, o.z + Math.cos(a) * k]; }
  go(kind: 'bts' | 'srt', b: Station) {
    const a = this.here(kind); if (a.name === b.name) return false; if (b.locked) { this.g.bus.emit('gate', this.g.world.districtAt(b.x, b.z)); return false; } if (this.g.s.player.place) this.g.exitPlace(); const cut = (line: number, s0: number, s1: number): P2[] => { const L = this.track(line), o: P2[] = [], n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / 8)); for (let i = 0; i <= n; i++) { const q = NET.along(L, s0 + (s1 - s0) * i / n); o.push([q.x, q.z]); } return o; }, S = (s: Station) => this.stops(s.line)[s.i];
    let path: P2[]; if (a.line === b.line) path = cut(a.line, S(a), S(b)); else { const i0 = NET.bts[a.line].st.find(s => s.name === 'สยาม')!.s, i1 = NET.bts[b.line].st.find(s => s.name === 'สยาม')!.s; path = a.name === 'สยาม' ? cut(b.line, i1, S(b)) : [...cut(a.line, S(a), i0), ...cut(b.line, i1, S(b)).slice(1)]; }
    return this.g.traffic.board(kind, { path: () => path, model: kind === 'bts' ? 'bts' : 'srt', color: kind === 'bts' ? '#f4f6f6' : '#e8b23c', y: kind === 'bts' ? BTS_Y : 0 }, this.exit(b), 'สถานี' + b.name, this.fare(kind, a, b), 3);
  }
}
