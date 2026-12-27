/** การจราจร: รถทั่วไปที่สตรีมรอบผู้เล่น รถของ NPC รถเมล์ ตำรวจ และพาหนะที่ผู้เล่นโดยสาร (แท็กซี่ วิน เมล์ รถไฟฟ้า รถไฟ) */
import type { Game } from '../core/Game';
import type { Npc, OwnedCar } from '../core/types';
import { angDiff, chance, clamp, dist, irand, pick } from '../core/util';
import type { P2 } from '../data/bangkok';
import { NET, type Edge, type Node } from './RoadNet';
import { laneOf, STOP_AT } from './WorldManager';
export type RideKind = 'taxi' | 'bus' | 'win' | 'bts' | 'srt';
export interface TCar { id: string; kind: 'npc' | 'taxi' | 'civ' | 'bus' | 'ride' | 'cop'; npc?: string; model: string; color: string; x: number; z: number; y?: number; yaw: number; v: number; path: P2[]; i: number; dwell: number; stuck: number; edge?: Edge; fwd?: boolean; stop?: number; rude?: boolean; panic?: number; think?: number; crew?: number; hp?: number; army?: boolean; aimT?: number; aim?: P2 }
export interface Ride { car: TCar; to: P2; label: string; kind: RideKind }
const CYCLE = 20, COL = ['#e8e4da', '#2b2f36', '#a8323a', '#4f6f9a', '#c9ced0', '#e0a03c', '#5a8a72', '#8a8f94', '#f4f1ea'];
export interface Signal { n: Node; ax: P2; ph: number }
export class TrafficManager {
  cars: TCar[] = []; active = true; ride: Ride | null = null; max = 26; signals: Signal[] = []; private byNpc = new Map<string, TCar>(); private id = 0; private spawnT = 0;
  constructor(private g: Game) {
    g.bus.on('load', () => this.reset()); let k = 0; for (const n of NET.nodes.values()) { const m = n.e.filter(e => !e.soi); if (m.length < 3 || n.ring) continue; const w = [...m].sort((a, b) => b.w - a.w)[0], p = this.dirAt(w, n); this.signals.push({ n, ax: p, ph: (k++ * 7) % CYCLE }); }
  }
  private dirAt(e: Edge, n: Node): P2 { const a = e.a === n, p = NET.along(e, a ? 12 : e.len - 12), dx = p.x - n.x, dz = p.z - n.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  controls(npc: string) { return this.active && this.byNpc.has(npc); }
  /** ทิศ (hx,hz) ได้ไฟเขียวที่แยกนี้ไหม */
  green(s: Signal, hx: number, hz: number) { const p = (this.g.s.time + s.ph) % CYCLE, main = Math.abs(hx * s.ax[0] + hz * s.ax[1]) > 0.7; return main ? p < 9 : p >= 10 && p < 19; }
  reset() { this.cars = []; this.byNpc.clear(); this.ride = null; for (let i = 0; i < 3; i++) { const c = this.mk('bus', 'bus', '#e8553f'); c.stop = (i * 7) % STOP_AT.length; const s = STOP_AT[c.stop]; this.nextStop(c, s.x, s.z); [c.x, c.z] = c.path[0]; } this.populate(true); }
  private mk(kind: TCar['kind'], model: string, color: string): TCar { const c: TCar = { id: kind + this.id++, kind, model, color, x: 0, z: 0, yaw: 0, v: 0, path: [], i: 0, dwell: 0, stuck: 0, rude: chance(0.22) }; this.cars.push(c); return c; }
  /** เติมรถรอบผู้เล่น ลบคันที่ไกลเกินมองเห็น */
  private populate(first = false) {
    const p = this.g.s.player, c0 = this.pos(p); this.cars = this.cars.filter(c => !['taxi', 'civ'].includes(c.kind) || dist(c.x, c.z, c0[0], c0[1]) < 330); const h = this.g.time.hour, load = h < 5 ? 0.45 : h > 22 ? 0.7 : (h > 7 && h < 9.5) || (h > 16 && h < 20) ? 1.15 : 0.95; let n = this.cars.filter(c => c.kind === 'taxi' || c.kind === 'civ').length;
    for (let t = 0; t < (first ? 160 : 14) && n < this.max * load; t++) {
      const e = pick(NET.edges); if (e.bridge && chance(0.5)) continue; if (e.soi && chance(0.8)) continue; const s = 14 + Math.random() * Math.max(1, e.len - 28), q = NET.along(e, s), d = dist(q.x, q.z, c0[0], c0[1]); if (d > 260 || (!first && d < 120)) continue; if (this.cars.some(c => dist(c.x, c.z, q.x, q.z) < 12)) continue;
      const r = Math.random(), tax = r < 0.24, model = tax ? (chance(0.72) ? 'taxi' : 'tuktuk') : r < 0.44 ? 'scooter' : r < 0.55 ? 'moto' : pick(['sedan', 'hatch', 'sedan', 'pickup', 'hatch', 'van', 'pickup', 'sport']), c = this.mk(tax ? 'taxi' : 'civ', model, tax ? (model === 'taxi' ? pick(['#ff5fa2', '#f7c51e', '#4fae5a', '#ff8a3c']) : pick(['#2f6fae', '#3fa796', '#e8553f'])) : pick(COL));
      c.edge = e; c.fwd = chance(0.5); c.path = this.lane(e, c.fwd, c.fwd ? s : e.len - s, model); c.i = 1; if (c.path.length < 2) { this.cars.pop(); continue; } [c.x, c.z] = c.path[0]; c.yaw = Math.atan2(c.path[1][0] - c.x, c.path[1][1] - c.z); c.v = 7; n++;
    }
  }
  pos(p = this.g.s.player): P2 { if (p.place) { const q = this.g.world.byId.get(p.place)!; return q.door; } return [p.x, p.z]; }
  /** เลนซ้ายของถนนช่วงหนึ่ง ตัดหัวท้ายที่แยก */
  private lane(e: Edge, fwd: boolean, from: number, model: string): P2[] {
    const a = fwd ? e.a : e.b, b = fwd ? e.b : e.a, s0 = Math.max(from, Math.min(a.r, e.len * 0.4)), s1 = e.len - Math.min(b.r, e.len * 0.4), o: P2[] = [], off = laneOf(e.w) + (['scooter', 'moto', 'bicycle'].includes(model) && e.w > 8 ? 1.1 : 0); for (let s = s0; s < s1 + 7; s += 7) { const q = NET.along(e, fwd ? Math.min(s, s1) : e.len - Math.min(s, s1)), k = fwd ? 1 : -1; o.push([q.x + q.tz * k * off, q.z - q.tx * k * off]); if (s >= s1) break; } return o;
  }
  private next(c: TCar) {
    const e = c.edge!, n = c.fwd ? e.b : e.a, dx = Math.sin(c.yaw), dz = Math.cos(c.yaw), o = n.e.filter(x => x !== e && (!x.soi || chance(0.25))), l = o.length ? o : n.e.filter(x => x !== e).length ? n.e.filter(x => x !== e) : [e]; const w = l.map(x => { const d = x === e ? [-dx, -dz] : this.dirAt(x, n); return { x, w: Math.max(0.08, d[0] * dx + d[1] * dz + 0.7) * (x.soi ? 0.3 : x.w / 10) }; }); let r = Math.random() * w.reduce((a, q) => a + q.w, 0), nx = w[0].x; for (const q of w) if ((r -= q.w) <= 0) { nx = q.x; break; }
    c.edge = nx; c.fwd = nx.a === n && !(nx === e && c.fwd === false); if (nx === e) c.fwd = !c.fwd; const p = this.lane(nx, c.fwd, 0, c.model); if (n.ring && p.length) { const a0 = Math.atan2(c.z - n.z, c.x - n.x), t = p[0]; let a1 = Math.atan2(t[1] - n.z, t[0] - n.x); while (a1 < a0 + 0.2) a1 += Math.PI * 2; const arc: P2[] = [], N = Math.ceil((a1 - a0) / 0.35); for (let i = 1; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; arc.push([n.x + Math.cos(a) * (n.ring + 1.5), n.z + Math.sin(a) * (n.ring + 1.5)]); } p.unshift(...arc); }
    c.path = p; c.i = 0;
  }
  private nextStop(c: TCar, x: number, z: number) { c.stop = (c.stop! + 1) % STOP_AT.length; const b = STOP_AT[c.stop]; c.path = this.g.world.drivePath(x, z, b.x, b.z); c.i = 0; }
  update(m: number) {
    const g = this.g; this.active = !g.s.player.place; if (!this.active) { if (this.byNpc.size) { this.byNpc.clear(); this.cars = this.cars.filter(c => c.kind !== 'npc'); } return; }
    if ((this.spawnT -= m) < 0) { this.spawnT = 0.7; this.populate(); }
    const [px, pz] = this.pos(); for (const n of g.s.npcs) if (n.travel?.mode === 'car' && !this.byNpc.has(n.id) && dist(n.x, n.z, px, pz) < 240) { const c = this.mk('npc', ['hatch', 'sedan', 'pickup', 'scooter', 'moto'][(n.id.charCodeAt(n.id.length - 1) + n.id.length) % 5], n.carC); Object.assign(c, { npc: n.id, x: n.x, z: n.z, yaw: n.yaw, v: 6, path: n.travel.path, i: n.travel.i }); this.byNpc.set(n.id, c); }
    const steps = Math.min(40, Math.ceil(m / 0.25)); for (let s = 0; s < steps; s++) for (const c of [...this.cars]) this.step(c, m / steps, m > 2);
  }
  private step(c: TCar, m: number, fast: boolean) {
    const g = this.g; if (c.panic) c.panic = Math.max(0, c.panic - m); if (c.dwell > 0) { c.dwell -= m; c.v = 0; return; } if (c.kind === 'cop') this.copThink(c, m);
    if (c.i >= c.path.length) return this.arrived(c);
    const [tx, tz] = c.path[c.i], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), hx = d > 0.01 ? dx / d : Math.sin(c.yaw), hz = d > 0.01 ? dz / d : Math.cos(c.yaw), ride = c.kind === 'ride', rail = c.y !== undefined, two = ['scooter', 'moto', 'bicycle'].includes(c.model);
    let top = rail ? 30 : ride ? 21 : c.kind === 'cop' ? this.copTop(c) : c.kind === 'bus' ? 10.5 : c.panic ? 20 : two ? 13.5 : 12; const last = c.i === c.path.length - 1; if (!rail && d < 16 && !last) { const n = c.path[c.i + 1], turn = Math.abs(angDiff(Math.atan2(hx, hz), Math.atan2(n[0] - tx, n[1] - tz))); if (turn > 0.3) top = Math.min(top, (c.kind === 'cop' || ride ? 8 : 5) + d * 0.5); } if (last && (d < 12 || rail && d < 40) && (ride || c.kind === 'bus')) top = Math.min(top, 2 + d * 0.8);
    if (!fast && !rail) {
      let block = false; if (!ride && c.kind !== 'cop' && !c.panic) for (const s of this.signals) { const ex = s.n.x - c.x, ez = s.n.z - c.z, f = ex * hx + ez * hz; if (f < s.n.r || f > s.n.r + 11 || Math.abs(ex * hz - ez * hx) > 9) continue; if (!this.green(s, hx, hz)) top = Math.min(top, Math.max(0, (f - s.n.r - 1.5) * 1.3)); break; }
      for (let i = 0; i < NET.crossings.length; i++) if (g.transit.closed(i)) { const q = NET.crossings[i], ex = q.x - c.x, ez = q.z - c.z, f = ex * hx + ez * hz; if (f > 5 && f < 18 && Math.abs(ex * hz - ez * hx) < 7) top = Math.min(top, Math.max(0, (f - 8) * 1.2)); }
      const look = 5 + c.v * 0.7 + (c.kind === 'bus' ? 4 : 0), ahead = (x: number, z: number, w: number) => { const f = (x - c.x) * hx + (z - c.z) * hz, l = Math.abs((x - c.x) * hz - (z - c.z) * hx); return f > 0.5 && f < look && l < w ? f : -1; };
      if (c.stuck < (c.kind === 'cop' ? 4 : 10)) for (const o of this.cars) if (o !== c && o.y === undefined && Math.abs(o.x - c.x) < 20) { const f = ahead(o.x, o.z, two ? 1.2 : 1.9); if (f > 0 && Math.cos(angDiff(c.yaw, o.yaw)) > 0.3) { top = Math.min(top, Math.max(0, (f - (two ? 4 : 6)) * 1.5)); block = true; } }
      if (!this.ride) { const dr = g.vehicles.driving, p = g.s.player, px = dr ? dr.x : p.x, pz = dr ? dr.z : p.z, cop = c.kind === 'cop', f = ahead(px, pz, dr ? 2.2 : 1.7); if (f > 0 && (cop || !c.panic && (!c.rude || dr))) { top = Math.min(top, Math.max(0, (f - (cop ? 8 : 5)) * 1.5)); if (c.v > 4 && f < 8 && !cop) g.bus.emit('sfx', 'honk'); } else if (!dr && !cop && c.v > 4.5 && dist(px, pz, c.x + hx * 1.4, c.z + hz * 1.4) < (two ? 0.9 : 1.5)) { g.combat.runOver(c.v, hx, hz); c.v *= 0.3; c.dwell = 0.8; } }
      // คนเดินถนน: เบรกให้ ถ้าไม่ทันจริง ๆ คือชนล้ม ไม่มีการวิ่งทะลุ
      const len = c.kind === 'bus' ? 4.7 : c.model === 'army' || c.model === 'tank' ? 3.2 : two ? 1.1 : 2.3, wid = two ? 0.65 : c.kind === 'bus' ? 1.5 : 1.25; for (const q of g.crowd.folk) { const ex = q.x - c.x, ez = q.z - c.z; if (Math.abs(ex) > 15 || Math.abs(ez) > 15) continue; const ped = 'role' in q ? q : null; if (ped ? ped.role === 'cop' && ped.unit === c.id : q === (c.npc && g.npcs.get(c.npc)) || (q as { travel: { mode: string } | null }).travel?.mode === 'car') continue;
        const f = ex * hx + ez * hz, l = ex * hz - ez * hx, down = ped ? ped.state === 'down' : g.combat.npcDown.has(q.id); if (f < -len || f > look + 2 || Math.abs(l) > wid + 0.35) continue;
        if (f > len * 0.4) { const hasty = c.kind !== 'cop' && (c.panic || c.rude && !down && f > len + 2); if (!hasty) top = Math.min(top, Math.max(0, (f - len - 1.3) * 1.6)); block = true; if (c.v > 5 && f < 9 && !down && chance(m * 2)) g.bus.emit('sfx', 'honk'); }
        if (Math.abs(f) < len + 0.25 && Math.abs(l) < wid) { const sd = l >= 0 ? 1 : -1; if (!down && c.v > 3.5 && c.kind !== 'cop') { if (ped) g.crowd.knock(ped, hx + hz * sd * 0.5, hz - hx * sd * 0.5, clamp(c.v * 2.6, 9, 38), false); else g.combat.bumpNpc(q as Npc, hx + hz * sd * 0.5, hz - hx * sd * 0.5); g.stat('npchits'); c.v *= 0.2; c.dwell = c.panic ? 0.4 : 2.2; g.bus.emit('sfx', 'crash'); } else { const k = (wid + 0.1 - Math.abs(l)) * Math.min(1, m * 8); g.crowd.shove(q, hz * sd * k, -hx * sd * k); if (c.v > 1.5) c.v = 1.5; } }
        else if (c.stuck > 3.5 && f > 0) { const sd = l >= 0 ? 1 : -1; g.crowd.shove(q, hz * sd * 1.7 * m, -hx * sd * 1.7 * m); } }
      c.stuck = block && c.v < 0.6 ? c.stuck + m : c.stuck > 7 && c.stuck < 14 ? c.stuck + m : 0;
    }
    c.v += clamp(top - c.v, -26 * m, (c.kind === 'cop' ? 14 : 7) * m); const go = Math.max(0, c.v) * m; c.yaw += angDiff(c.yaw, Math.atan2(hx, hz)) * Math.min(1, m * (3 + c.v * 0.45));
    if (go >= d) { c.x = tx; c.z = tz; c.i++; } else { c.x += hx * go; c.z += hz * go; if (d < 2.5 && !last) c.i++; }
    if (c.npc) { const n = g.npcs.get(c.npc)!; n.x = c.x; n.z = c.z; n.yaw = c.yaw; if (n.travel) n.travel.i = c.i; else this.drop(c); }
    if (ride) { g.s.player.x = c.x; g.s.player.z = c.z; g.s.player.yaw = c.yaw; }
  }
  // ── ตำรวจ ──
  addCop(x: number, z: number, model: 'police' | 'army' | 'tank' = 'police', crew = 2) { const c = this.mk('cop', model, model === 'police' ? '#f4f1ea' : '#5a6a42'); c.x = x; c.z = z; c.crew = crew; c.army = model !== 'police'; c.hp = model === 'tank' ? 3 : 1; c.think = 0; c.rude = false; return c; }
  /** ความเร็วไล่ล่า: ยิ่งใกล้ยิ่งช้า ไม่พุ่งชน */
  private copTop(c: TCar) { const g = this.g, p = g.s.player, d = dist(c.x, c.z, p.x, p.z), dr = g.vehicles.driving, slow = c.model === 'tank' ? 8 : c.model === 'army' ? 19 : 24; if (c.model === 'tank') return d < 20 ? 0 : slow; if (dr) return Math.min(slow, Math.max(Math.abs(g.vehicles.v) + (d - 9) * 0.6, 0)); return d < 11 ? 0 : Math.min(slow, 4 + (d - 11) * 0.45); }
  /** เลิกไล่: กลับไปขับตามถนนปกติ */
  retire(c: TCar) { c.kind = 'civ'; c.crew = undefined; c.dwell = 0; const h = NET.nearest(c.x, c.z)!; c.edge = h.e; c.fwd = true; c.path = this.lane(h.e, true, h.s, c.model); c.i = 0; }
  private copThink(c: TCar, m: number) {
    const g = this.g, p = g.s.player, V = g.vehicles, d = dist(c.x, c.z, p.x, p.z); if (c.model === 'tank') this.tankThink(c, m, d); if ((c.think = (c.think ?? 0) - m) > 0) return; c.think = 0.8; if (!g.s.wanted) return this.retire(c);
    const out = g.crowd.peds.filter(q => q.unit === c.id && !q.ko).length; if (out) { c.path = []; c.dwell = 0.8; return; } const off = NET.clearance(p.x, p.z) > 6;
    if (c.crew && (V.driving ? d < 13 && Math.abs(V.v) < 2 : d < 17 || d < 45 && off && c.v < 1.5)) { const hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), n = c.crew; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, b = n > 2 ? -2.6 - Math.floor(i / 2) * 0.9 : 0.4, w = n > 2 ? 0.8 : 1.7; g.crowd.addCop(c.x + hx * b + hz * s * w, c.z + hz * b - hx * s * w, !!c.army, c.id); } c.crew = 0; c.path = []; c.v = 0; c.dwell = 0.8; g.bus.emit('sfx', 'door'); return; }
    if (V.driving && d < 24 && c.crew && g.s.wanted >= 3 && chance(0.55)) g.combat.fireAt(c.x, c.z, 1.4, c.army ? 'smg' : 'pistol', d);
    c.path = g.world.drivePath(c.x, c.z, p.x, p.z); while (c.path.length > 1 && dist(c.path[c.path.length - 1][0], c.path[c.path.length - 1][1], p.x, p.z) < 6) c.path.pop(); c.i = Math.min(1, c.path.length - 1);
  }
  /** รถถัง: เล็งให้เห็นก่อน 1.3 วินาที แล้วค่อยยิง ให้ผู้เล่นมีเวลาหลบ */
  private tankThink(c: TCar, m: number, d: number) { const g = this.g, p = g.s.player; if (!g.s.wanted || g.combat.busyDown) { c.aim = undefined; return; } if (c.aim) { if ((c.aimT = (c.aimT ?? 0) - m) <= 0) { g.combat.shell(c.x, c.z, c.aim[0], c.aim[1], false); c.aim = undefined; c.aimT = 4.6; } return; } if ((c.aimT = (c.aimT ?? 3) - m) <= 0 && d < 62 && d > 9 && !g.combat.sacred) { c.aim = [p.x + (Math.random() - 0.5) * 2.4, p.z + (Math.random() - 0.5) * 2.4]; c.aimT = 1.3; g.bus.emit('sfx', 'beep'); } }
  /** เสียงปืนหรือระเบิด: คนขับแถวนั้นเหยียบหนี */
  scare(x: number, z: number, r = 40) { for (const c of this.cars) if ((c.kind === 'civ' || c.kind === 'taxi') && dist(c.x, c.z, x, z) < r) c.panic = 9; }
  /** เอารถออกจากถนนเพื่อให้ผู้เล่นขับต่อ */
  take(c: TCar): OwnedCar { this.drop(c); if (c.npc) { const n = this.g.npcs.get(c.npc)!; if (n.travel) n.travel = { ...n.travel, path: this.g.world.walkPath(n.x, n.z, ...this.g.world.byId.get(n.travel.dest)!.door), i: 0, mode: 'walk' }; } return { uid: 'h' + this.id++, model: c.model === 'taxi' ? 'taxi' : c.model, color: c.color, x: c.x, z: c.z, yaw: c.yaw, fuel: irand(12, 30), tune: 0, dmg: 0, hot: true }; }
  drop(c: TCar) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); if (c.npc) this.byNpc.delete(c.npc); }
  private arrived(c: TCar) {
    if (c.kind === 'npc') { this.drop(c); const n = this.g.npcs.get(c.npc!)!; if (n.travel) this.g.npcs.arrive(n, n.travel.dest, n.act); } else if (c.kind === 'bus') { c.dwell = 6; this.nextStop(c, c.x, c.z); c.i = 1; } else if (c.kind === 'ride') this.endRide(); else if (c.kind === 'cop') { c.v = 0; } else if (c.edge) this.next(c); else this.drop(c);
  }
  // ── โดยสาร ──
  /** taxi/win = ถึงหน้าประตู, bus = ถึงป้าย */
  startRide(kind: 'taxi' | 'bus' | 'win', dest: string | number, fare: number) {
    const g = this.g, p = g.s.player; let to: P2, label: string; if (typeof dest === 'number') { const s = STOP_AT[dest]; to = [s.x + Math.sin(s.yaw) * 1.6, s.z + Math.cos(s.yaw) * 1.6]; label = 'ป้าย' + s.name; } else { const q = g.world.byId.get(dest)!; to = q.door; label = q.name; if (!g.world.unlocked(q.district)) { g.bus.emit('gate', q.district); return false; } }
    return this.board(kind, { path: () => g.world.drivePath(p.x, p.z, to[0], to[1]), model: kind === 'bus' ? 'bus' : kind === 'win' ? 'win' : 'taxi', color: kind === 'bus' ? '#e8553f' : kind === 'win' ? '#d8322c' : '#ff5fa2' }, to, label, fare, kind === 'bus' ? irand(4, 9) : kind === 'win' ? 1 : irand(2, 5));
  }
  board(kind: RideKind, o: { path: () => P2[]; model: string; color: string; y?: number }, to: P2, label: string, fare: number, wait: number) {
    const g = this.g, p = g.s.player, NM = { taxi: 'รอแท็กซี่', bus: 'รอรถเมล์', win: 'ใส่หมวกกันน็อก', bts: 'รอรถไฟฟ้าเข้าชานชาลา', srt: 'รอรถไฟเข้าชานชาลา' }; if (this.ride || p.place) return false; if (g.s.wanted > 1) { g.bus.emit('toast', { text: 'ตำรวจตามอยู่ ไม่มีใครกล้ารับคุณ', icon: 'siren', tone: 'bad' }); return false; } if (!g.eco.spend(fare, 'ค่าโดยสาร')) return false;
    g.actions.run({ id: 'wait', label: NM[kind], icon: { taxi: 'car-taxi-front', bus: 'bus', win: 'bike', bts: 'train-front', srt: 'train-front' }[kind], anim: 'stand', mins: wait, ff: 2, onDone: ok => { if (!ok) { g.eco.earn(fare, 'คืนค่าโดยสาร'); return; }
      const path = o.path(), car = this.mk('ride', o.model, o.color); Object.assign(car, { path, i: 1, y: o.y, x: path[0]?.[0] ?? p.x, z: path[0]?.[1] ?? p.z, yaw: path[1] ? Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]) : 0 }); this.ride = { car, to, label, kind }; g.stat('rides'); g.stat(kind); g.bus.emit('ride', { kind, dest: label }); } }); return true;
  }
  fare(x: number, z: number, q: P2, k = 1) { return this.g.eco.price((35 + Math.round(dist(x, z, q[0], q[1]) * 0.16)) * k); }
  skipRide() { if (!this.ride) return; const c = this.ride.car; let d = 0, x = c.x, z = c.z; for (let i = c.i; i < c.path.length; i++) { d += dist(x, z, c.path[i][0], c.path[i][1]);[x, z] = c.path[i]; } this.g.simulate(d / 20); this.endRide(); }
  private endRide() { const r = this.ride; if (!r) return; this.ride = null; this.cars = this.cars.filter(c => c.kind !== 'ride'); const p = this.g.s.player; [p.x, p.z] = r.to; this.g.world.collide(p, 0.4); this.g.bus.emit('toast', { text: 'ถึงแล้ว: ' + r.label, icon: 'map-pin', tone: 'good' }); this.g.bus.emit('ride', { kind: '', dest: '' }); this.populate(true); this.g.crowd.refill(); }
}
