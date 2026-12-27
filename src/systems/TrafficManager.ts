/** รถบนถนน: รถของ NPC ที่กำลังเดินทางจริง แท็กซี่ (เรียกได้) รถเมล์ (ขึ้นได้) รถส่งของ และรถที่ผู้เล่นโดยสาร */
import type { Game } from '../core/Game';
import type { OwnedCar } from '../core/types';
import { angDiff, clamp, dist, irand, pick, rand } from '../core/util';
import { BUS_STOPS, CITY_D, COLS, P, ROWS } from './WorldManager';
export interface TCar { id: string; kind: 'npc' | 'taxi' | 'van' | 'bus' | 'ride'; npc?: string; model: string; color: string; x: number; z: number; yaw: number; v: number; path: [number, number][]; i: number; dwell: number; stuck: number; node?: [number, number]; from?: [number, number]; stop?: number }
const CYCLE = 18;
export class TrafficManager {
  cars: TCar[] = []; active = true; ride: { car: TCar; dest: string | number; label: string } | null = null; private byNpc = new Map<string, TCar>();
  constructor(private g: Game) { g.bus.on('load', () => this.reset()); }
  controls(npc: string) { return this.active && this.byNpc.has(npc); }
  /** true = ทิศตะวันออก-ตะวันตกไฟเขียว */
  light(axis: 'x' | 'z') { const p = this.g.s.time % CYCLE; return axis === 'x' ? p < 8 : p >= 9 && p < 17; }
  reset() { this.cars = []; this.byNpc.clear(); this.ride = null; for (let i = 0; i < 7; i++) this.spawn('taxi', i); for (let i = 0; i < 5; i++) this.spawn('van', i); for (let i = 0; i < 2; i++) this.spawn('bus', i); }
  private spawn(kind: 'taxi' | 'van' | 'bus', n: number) {
    const c: TCar = { id: kind + n, kind, model: kind === 'bus' ? 'bus' : kind === 'van' ? 'van' : 'tuktuk', color: kind === 'taxi' ? pick(['#ffc145', '#3fa796', '#ff6b4a']) : kind === 'van' ? pick(['#f4efe4', '#5a7bb0', '#9cc5a1']) : '#e8553f', x: 0, z: 0, yaw: 0, v: 0, path: [], i: 0, dwell: 0, stuck: 0 };
    if (kind === 'bus') { c.stop = n * 3; const s = BUS_STOPS[c.stop]; c.x = s[0]; c.z = s[1]; this.nextStop(c); c.x = c.path[0][0]; c.z = c.path[0][1]; }
    else { c.node = [irand(1, COLS - 1), irand(1, ROWS - 1)]; c.from = [c.node[0] - 1, c.node[1]]; this.wander(c); c.x = c.path[0][0]; c.z = c.path[0][1]; }
    this.cars.push(c);
  }
  private nextStop(c: TCar) { const a = BUS_STOPS[c.stop!], b = BUS_STOPS[c.stop = (c.stop! + 1) % BUS_STOPS.length]; c.path = this.g.world.drivePath(a[0], a[1], b[0], b[1]); c.i = 0; }
  private wander(c: TCar) {
    const nodes: [number, number][] = [c.from!, c.node!]; for (let k = 0; k < 24; k++) { const a = nodes[nodes.length - 2], b = nodes[nodes.length - 1], o = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(d => [b[0] + d[0], b[1] + d[1]] as [number, number]).filter(q => q[0] >= 0 && q[0] <= COLS && q[1] >= 0 && q[1] <= ROWS && !(q[0] === a[0] && q[1] === a[1])); nodes.push(pick(o)); }
    c.path = this.g.world.laneOffset(nodes.map(q => [q[0] * P, q[1] * P])); c.i = c.x || c.z ? 1 : 0; c.path.pop(); c.from = nodes[nodes.length - 3]; c.node = nodes[nodes.length - 2]; if (c.x || c.z) c.i = 1;
  }
  update(m: number) {
    const g = this.g; this.active = !g.s.player.place;
    if (!this.active) { this.byNpc.clear(); this.cars = this.cars.filter(c => c.kind !== 'npc'); return; }
    for (const n of g.s.npcs) if (n.travel?.mode === 'car' && !this.byNpc.has(n.id)) { const c: TCar = { id: 'n' + n.id, kind: 'npc', npc: n.id, model: ['hatch', 'sedan', 'pickup', 'hatch', 'scooter'][n.id.charCodeAt(n.id.length - 1) % 5], color: n.carC, x: n.x, z: n.z, yaw: n.yaw, v: 6, path: n.travel.path, i: n.travel.i, dwell: 0, stuck: 0 }; this.byNpc.set(n.id, c); this.cars.push(c); }
    const steps = Math.min(40, Math.ceil(m / 0.25)); for (let s = 0; s < steps; s++) for (const c of [...this.cars]) this.step(c, m / steps, m > 2);
  }
  private step(c: TCar, m: number, fast: boolean) {
    const g = this.g; if (c.dwell > 0) { c.dwell -= m; c.v = 0; return; }
    if (c.i >= c.path.length) return this.arrived(c);
    const [tx, tz] = c.path[c.i], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), hx = d > 0.01 ? dx / d : Math.sin(c.yaw), hz = d > 0.01 ? dz / d : Math.cos(c.yaw), ride = c.kind === 'ride';
    let top = ride ? 21 : c.kind === 'bus' ? 10.5 : 12.5; const last = c.i === c.path.length - 1; if (d < 14 && !last) { const n = c.path[c.i + 1], turn = Math.abs(angDiff(Math.atan2(hx, hz), Math.atan2(n[0] - tx, n[1] - tz))); if (turn > 0.3) top = Math.min(top, 5 + d * 0.5); } if (last && d < 10) top = Math.min(top, 2 + d);
    if (!fast) {
      let block = false; const ax = Math.abs(hx) > 0.7 ? 'x' : 'z', s = ax === 'x' ? hx : hz, pos = ax === 'x' ? c.x : c.z, dir = Math.sign(s), node = (dir > 0 ? Math.ceil((pos + 9) / P) : Math.floor((pos - 9) / P)), other = Math.round((ax === 'x' ? c.z : c.x) / P), stopD = Math.abs(node * P - pos) - 10.5;
      const inner = ax === 'x' ? node > 0 && node < COLS && other > 0 && other < ROWS : node > 0 && node < ROWS && other > 0 && other < COLS; if (inner && !ride && stopD > -1 && stopD < 9 && !this.light(ax)) { top = Math.min(top, Math.max(0, stopD * 1.2)); }
      const look = 5 + c.v * 0.7 + (c.kind === 'bus' ? 4 : 0); const ahead = (x: number, z: number, w: number) => { const f = (x - c.x) * hx + (z - c.z) * hz, l = Math.abs((x - c.x) * hz - (z - c.z) * hx); return f > 0.5 && f < look && l < w ? f : -1; };
      if (c.stuck < 14) for (const o of this.cars) if (o !== c) { const f = ahead(o.x, o.z, 2); if (f > 0 && Math.cos(angDiff(c.yaw, o.yaw)) > 0.3) { top = Math.min(top, Math.max(0, (f - 6) * 1.5)); block = true; } }
      const p = g.s.player, dr = g.vehicles.driving, px = dr ? dr.x : p.x, pz = dr ? dr.z : p.z; if (!this.ride) { const f = ahead(px, pz, dr ? 2.4 : 1.8); if (f > 0) { top = Math.min(top, Math.max(0, (f - 5) * 1.5)); if (c.v > 4 && f < 8) g.bus.emit('sfx', 'honk'); } }
      if (c.stuck < 8) for (const n of g.npcs.near(60)) if (n.travel?.mode === 'walk') { const f = ahead(n.x, n.z, 1.5); if (f > 0) { top = Math.min(top, Math.max(0, (f - 4) * 1.5)); block = true; } }
      c.stuck = block && c.v < 0.6 ? c.stuck + m : c.stuck > 14 && c.stuck < 18 ? c.stuck + m : 0;
    }
    c.v += clamp(top - c.v, -26 * m, 7 * m); const go = Math.max(0, c.v) * m; c.yaw += angDiff(c.yaw, Math.atan2(hx, hz)) * Math.min(1, m * (3 + c.v * 0.45));
    if (go >= d) { c.x = tx; c.z = tz; c.i++; } else { c.x += hx * go; c.z += hz * go; if (d < 2.5 && !last) c.i++; }
    if (c.npc) { const n = g.npcs.get(c.npc)!; n.x = c.x; n.z = c.z; n.yaw = c.yaw; if (n.travel) n.travel.i = c.i; else this.drop(c); }
    if (ride) { g.s.player.x = c.x; g.s.player.z = c.z; g.s.player.yaw = c.yaw; }
  }
  private drop(c: TCar) { this.cars.splice(this.cars.indexOf(c), 1); if (c.npc) this.byNpc.delete(c.npc); }
  private arrived(c: TCar) {
    if (c.kind === 'npc') { this.drop(c); const n = this.g.npcs.get(c.npc!)!; if (n.travel) this.g.npcs.arrive(n, n.travel.dest, n.act); } else if (c.kind === 'bus') { c.dwell = 6; this.nextStop(c); c.i = 1; } else if (c.kind === 'ride') this.endRide(); else this.wander(c);
  }
  /** kind: taxi = ถึงหน้าประตู, bus = ถึงป้าย */
  startRide(kind: 'taxi' | 'bus', dest: string | number, fare: number) {
    const g = this.g, p = g.s.player; if (this.ride || p.place) return false; if (!g.eco.spend(fare, kind === 'bus' ? 'ค่ารถเมล์' : 'ค่าโดยสาร')) return false;
    let tx: number, tz: number, label: string; if (typeof dest === 'number') { [tx, tz] = BUS_STOPS[dest]; label = 'ป้าย' + BUS_STOPS[dest][3]; } else { const q = g.world.byId.get(dest)!; [tx, tz] = q.door; label = q.name; }
    g.actions.run({ id: 'wait', label: kind === 'bus' ? 'รอรถเมล์' : 'รอรถมารับ', icon: kind === 'bus' ? 'bus' : 'car-taxi-front', anim: 'stand', mins: kind === 'bus' ? irand(4, 9) : irand(2, 5), ff: 2, onDone: ok => { if (!ok) { g.eco.earn(fare, 'คืนค่าโดยสาร'); return; }
      const path = g.world.drivePath(p.x, p.z, tx, tz), car: TCar = { id: 'ride', kind: 'ride', model: kind === 'bus' ? 'bus' : 'tuktuk', color: kind === 'bus' ? '#e8553f' : '#ffc145', x: path[0]?.[0] ?? p.x, z: path[0]?.[1] ?? p.z, yaw: path[1] ? Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]) : 0, v: 0, path, i: 1, dwell: 0, stuck: 0 }; this.cars.push(car); this.ride = { car, dest, label }; g.stat('rides'); g.bus.emit('ride', { kind, dest: label }); } }); return true;
  }
  fare(x: number, z: number, q: [number, number]) { return this.g.eco.price(35 + Math.round(dist(x, z, q[0], q[1]) * 0.28)); }
  skipRide() { if (!this.ride) return; const c = this.ride.car; let d = 0, x = c.x, z = c.z; for (let i = c.i; i < c.path.length; i++) { d += dist(x, z, c.path[i][0], c.path[i][1]);[x, z] = c.path[i]; } this.g.simulate(d / 18); this.endRide(); }
  private endRide() { const r = this.ride; if (!r) return; this.ride = null; this.cars = this.cars.filter(c => c.kind !== 'ride'); const p = this.g.s.player; [p.x, p.z] = typeof r.dest === 'number' ? [BUS_STOPS[r.dest][0], BUS_STOPS[r.dest][1] + (BUS_STOPS[r.dest][2] ? 1.8 : -1.8)] : this.g.world.byId.get(r.dest)!.door; if (p.z > CITY_D + 60) p.z = CITY_D + 60; this.g.bus.emit('toast', { text: 'ถึงแล้ว: ' + r.label, icon: 'map-pin', tone: 'good' }); this.g.bus.emit('ride', { kind: '', dest: '' }); void rand; }
}
