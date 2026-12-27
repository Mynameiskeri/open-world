/** รถของผู้เล่น: ฟิสิกส์แบบอาร์เคด น้ำมัน ความเสียหาย การชน และการแข่ง */
import { CARS } from '../core/content';
import type { Game } from '../core/Game';
import type { OwnedCar } from '../core/types';
import { chance, clamp, dist, pick, rand, short } from '../core/util';
import { CITY_D, COLS, P, ROWS } from './WorldManager';
export interface DriveInput { gas: number; steer: number; brake: boolean }
export const RACES = [
  { id: 'rookie', name: 'รอบมือใหม่', fee: 300, prize: 1300, rival: 13.5, need: 0 }, { id: 'mid', name: 'รอบถนนริมอ่าว', fee: 1200, prize: 5200, rival: 19, need: 3 }, { id: 'pro', name: 'ศึกโกดังเจ็ด', fee: 5000, prize: 24000, rival: 27, need: 6 }];
const TRACK: [number, number][] = [[8, 1], [8, 0], [4, 0], [4, 1], [4, 3], [6, 3], [6, 5], [8, 5], [8, 1], [7, 1]];
export interface Race { def: typeof RACES[number]; i: number; t: number; count: number; pts: [number, number][]; rival: { x: number; z: number; yaw: number; d: number; done: boolean }; len: number }

export class VehicleManager {
  driving: OwnedCar | null = null; v = 0; slip = 0; private hitCd = 0; race: Race | null = null; private km = 0; private skid = 0;
  constructor(private g: Game) { g.bus.on('load', () => { this.driving = null; this.race = null; this.v = 0; }); }
  def(c: OwnedCar) { return CARS[c.model]; }
  topSpeed(c: OwnedCar) { return this.def(c).top * (1 + c.tune * 0.06) * (1 - c.dmg / 250); }
  /** จุดจอดเลียบทางเท้าใกล้พิกัด */
  curb(x: number, z: number) { const j = clamp(Math.round(z / P), 0, ROWS); let px = clamp(x, 14, COLS * P - 14); const m = ((px % P) + P) % P; if (m < 13) px += 13 - m; if (m > P - 13) px -= m - (P - 13); const side = z >= j * P ? 1 : -1, zz = j * P + side * 5.4; for (let k = 0; k < 8; k++) { if (!this.g.s.player.cars.some(c => dist(c.x, c.z, px, zz) < 5.5)) break; px += 6; } return { x: px, z: zz, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2 }; }
  buy(model: string, color: string) {
    const d = CARS[model], g = this.g; if (!g.eco.spend(g.eco.price(d.price), 'ซื้อ ' + d.name)) return false; const lot = g.world.byId.get('carlot')!, at = this.curb(lot.door[0] + 8, lot.door[1]);
    g.s.player.cars.push({ uid: 'c' + g.s.counters.id++, model, color, ...at, fuel: d.tank * 0.6, tune: 0, dmg: 0 }); if (d.fame) g.s.player.fame = clamp(g.s.player.fame + d.fame); g.bus.emit('carsChanged', undefined); g.missions.check(); g.bus.emit('toast', { text: `${d.name} จอดรออยู่หน้าเต็นท์แล้ว`, icon: 'car', tone: 'good' }); g.news(`${g.s.player.name} ถอย${d.name}ป้ายแดง`); return true;
  }
  sell(uid: string) { const p = this.g.s.player, c = p.cars.find(c => c.uid === uid)!; if (this.driving === c) return; p.cars.splice(p.cars.indexOf(c), 1); this.g.eco.earn(Math.round(this.def(c).price * 0.6 * (1 - c.dmg / 200)), 'ขาย ' + this.def(c).name); this.g.bus.emit('carsChanged', undefined); }
  recall(uid: string) { const p = this.g.s.player, c = p.cars.find(c => c.uid === uid)!; if (p.place || this.driving) { this.g.bus.emit('toast', { text: 'ออกไปข้างนอกก่อนถึงจะเรียกรถได้', icon: 'car' }); return; } if (!this.g.eco.spend(200, 'ค่าคนขับเอารถมาส่ง')) return; Object.assign(c, this.curb(p.x, p.z)); this.g.bus.emit('carsChanged', undefined); this.g.bus.emit('toast', { text: this.def(c).name + ' มาจอดใกล้คุณแล้ว', icon: 'car', tone: 'good' }); }
  nearCar(r = 4.2) { const p = this.g.s.player; if (p.place) return null; return p.cars.map(c => ({ c, d: dist(c.x, c.z, p.x, p.z) })).filter(o => o.d < r).sort((a, b) => a.d - b.d)[0]?.c ?? null; }
  enter(c: OwnedCar) { if (this.g.s.player.place || this.g.traffic.ride) return; this.g.actions.clear(); this.driving = c; this.v = 0; this.g.s.player.x = c.x; this.g.s.player.z = c.z; this.g.bus.emit('sfx', 'door'); this.g.bus.emit('carsChanged', undefined); if (this.g.s.player.drunk > 35) this.g.bus.emit('toast', { text: 'คุณเมาอยู่! ตำรวจตั้งด่านแถวนี้', icon: 'siren', tone: 'bad' }); }
  exit() { const c = this.driving; if (!c) return; if (Math.abs(this.v) > 4) { this.g.bus.emit('toast', { text: 'ชะลอรถก่อน', icon: 'car' }); return; } this.forceExit(); }
  forceExit() { const c = this.driving; if (!c) return; if (this.race) this.endRace(false); const p = this.g.s.player, s = { x: c.x + Math.cos(c.yaw) * 2, z: c.z - Math.sin(c.yaw) * 2 }; if (this.g.world.collide(s, 0.5)) { s.x = c.x - Math.cos(c.yaw) * 2; s.z = c.z + Math.sin(c.yaw) * 2; this.g.world.collide(s, 0.5); } p.x = s.x; p.z = s.z; p.yaw = c.yaw; this.driving = null; this.v = 0; this.g.bus.emit('sfx', 'door'); this.g.bus.emit('carsChanged', undefined); }
  update(dt: number, inp: DriveInput) {
    const c = this.driving, g = this.g; this.hitCd -= dt; if (this.race) this.raceTick(dt); if (!c) return; const d = this.def(c), wet = g.weather.wet ? 0.72 : 1, sk = g.s.player.skills.driving ?? 0;
    const top = this.topSpeed(c), locked = this.race && this.race.count > 0; let gas = locked || c.fuel <= 0 ? 0 : inp.gas; const drunk = g.s.player.drunk > 35 ? Math.sin(performance.now() / 420) * 0.35 : 0;
    if (gas > 0) this.v += (this.v < 0 ? 20 : d.accel * (1 + c.tune * 0.05) * (1 - Math.max(0, this.v) / top)) * gas * dt; else if (gas < 0) this.v += (this.v > 0.5 ? -22 * wet : -5) * -gas * dt; else this.v -= this.v * 0.55 * dt;
    if (inp.brake) this.v -= clamp(this.v, -26 * dt, 26 * dt) * 0.9; this.v = clamp(this.v, -7, top); if (Math.abs(this.v) < 0.05 && !gas) this.v = 0;
    const grip = d.grip * wet * (1 + sk * 0.02) * (inp.brake ? 1.35 : 1), k = Math.min(1, Math.abs(this.v) / 6) / (1 + Math.abs(this.v) / 26); c.yaw -= clamp(inp.steer + drunk, -1, 1) * grip * k * Math.sign(this.v) * dt;
    this.slip = Math.abs(inp.steer) * Math.max(0, this.v - 12) / 20 + (inp.brake && this.v > 8 ? 0.7 : 0); this.skid -= dt; if (this.slip > 0.75 && this.skid < 0) { this.skid = 0.5; g.bus.emit('sfx', 'skid'); }
    const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw), len = d.kind === 'scooter' ? 0.5 : 1.3, rad = d.kind === 'scooter' ? 0.6 : 1.05; c.x += dx * this.v * dt; c.z += dz * this.v * dt;
    for (const s of [len, -len]) { const q = { x: c.x + dx * s, z: c.z + dz * s }, ox = q.x, oz = q.z; if (g.world.collide(q, rad)) { c.x += q.x - ox; c.z += q.z - oz; const imp = Math.abs(this.v); if (imp > 7 && this.hitCd < 0) { this.hitCd = 0.6; c.dmg = clamp(c.dmg + imp * 0.45); g.needs.add({ stress: imp * 0.25, health: imp > 18 ? -5 : 0 }); g.bus.emit('sfx', 'crash'); } this.v *= Math.pow(0.02, dt); } }
    if (c.z > CITY_D + 50) this.v *= Math.pow(0.05, dt);
    for (const o of g.traffic.cars) if (dist(o.x, o.z, c.x, c.z) < (o.kind === 'bus' ? 3.6 : 2.6)) { const a = Math.atan2(c.x - o.x, c.z - o.z); c.x += Math.sin(a) * 0.25; c.z += Math.cos(a) * 0.25; if (Math.abs(this.v) > 6 && this.hitCd < 0) { this.hitCd = 1.2; c.dmg = clamp(c.dmg + Math.abs(this.v) * 0.5); const fine = Math.min(g.s.player.money, 400); g.eco.spend(fine, 'ค่าเสียหายคู่กรณี', true); g.bus.emit('toast', { text: `เฉี่ยวรถคนอื่น จ่ายค่าเสียหาย ฿${fine}`, icon: 'car', tone: 'bad' }); g.bus.emit('sfx', 'crash'); if (o.npc) g.rels.change(o.npc, -12, 0, 'ขับรถชน'); } this.v *= 0.6; o.v = 0; }
    for (const n of g.npcs.near(5)) if (dist(n.x, n.z, c.x, c.z) < 1.9 && Math.abs(this.v) > 3 && this.hitCd < 0) { this.hitCd = 2; const hard = Math.abs(this.v) > 12, fine = hard ? 2500 : 500; this.v *= 0.25; n.x += dx * 2.6; n.z += dz * 2.6; g.rels.change(n.id, hard ? -45 : -20, 0, 'ถูกคุณขับรถชน'); g.s.player.rep = clamp(g.s.player.rep - (hard ? 9 : 4)); g.eco.spend(fine, 'ค่าปรับและค่ารักษาผู้บาดเจ็บ', true); g.needs.add({ stress: 22, happy: -8 }); g.stat('crashes'); g.bus.emit('sfx', 'crash'); g.bus.emit('toast', { text: `คุณชน${short(n.name)}! เสียค่าปรับ ฿${fine} และเสียชื่อเสียง`, icon: 'siren', tone: 'bad' }); }
    const m = Math.abs(this.v) * dt; this.km += m; if (this.km > 100) { this.km -= 100; g.stat('km', 0.1); g.chars.gain('driving', 2.2 + (this.race ? 3 : 0)); c.fuel = Math.max(0, c.fuel - d.use * 0.14 * 1.6); if (c.fuel <= 0) g.bus.emit('toast', { text: 'น้ำมันหมด! เรียกปั๊มเคลื่อนที่ได้จากแอปรถ', icon: 'fuel', tone: 'bad' });
      if (g.s.player.drunk > 35 && chance(0.09)) { g.eco.spend(3000, 'ค่าปรับเมาแล้วขับ', true); g.s.player.rep = clamp(g.s.player.rep - 10); this.v = 0; g.bus.emit('dialog', { title: 'ด่านตรวจ', text: 'เครื่องเป่าฟ้องชัดเจน ปรับ ฿3,000 และยึดกุญแจ คืนนี้นั่งรถกลับเถอะ', icon: 'siren', choices: [{ label: 'ยอมรับผิด', fn: () => this.forceExit() }] }); } }
    g.s.player.x = c.x; g.s.player.z = c.z; g.s.player.yaw = c.yaw;
  }
  refuel(remote = false) { const g = this.g, c = remote ? this.driving ?? this.nearCar(8) : this.nearCar(14) ?? this.driving; if (!c) { g.bus.emit('toast', { text: 'ไม่มีรถของคุณจอดอยู่ใกล้ ๆ', icon: 'fuel', tone: 'bad' }); return; } const need = this.def(c).tank - c.fuel, cost = Math.ceil(need * 38 * (remote ? 1.5 : 1)); if (need < 0.5) { g.bus.emit('toast', { text: 'น้ำมันเต็มถังอยู่แล้ว', icon: 'fuel' }); return; } const can = Math.min(cost, g.s.player.money); if (can < 20) { g.bus.emit('toast', { text: 'เงินไม่พอเติมน้ำมัน', icon: 'fuel', tone: 'bad' }); return; } g.eco.spend(can, 'ค่าน้ำมัน'); c.fuel += need * can / cost; g.bus.emit('toast', { text: `เติมน้ำมันแล้ว ฿${can}`, icon: 'fuel', tone: 'good' }); }
  repairCost(c: OwnedCar) { return this.g.eco.price(c.dmg * this.def(c).price * 0.0012 + c.dmg * 8); }
  tuneCost(c: OwnedCar) { return this.g.eco.price(this.def(c).price * 0.14 * (c.tune + 1) + 1500); }
  repair(c: OwnedCar) { if (c.dmg > 0.5 && this.g.eco.spend(this.repairCost(c), 'ซ่อม ' + this.def(c).name)) c.dmg = 0; }
  tuneUp(c: OwnedCar) { if (c.tune < 4 && this.g.eco.spend(this.tuneCost(c), 'แต่งเครื่อง')) c.tune++; }
  paint(c: OwnedCar, color: string) { if (this.g.eco.spend(this.g.eco.price(1800), 'ทำสีรถ')) { c.color = color; this.g.bus.emit('carsChanged', undefined); } }
  // ── แข่ง ──
  startRace(id: string): boolean {
    const g = this.g, def = RACES.find(r => r.id === id)!, p = g.s.player, hq = g.world.byId.get('racehq')!; if (g.chars.level('driving') < def.need) { g.bus.emit('toast', { text: `ต้องมีทักษะขับขี่ระดับ ${def.need}`, icon: 'flag', tone: 'bad' }); return false; }
    const c = p.cars.filter(c => c.model !== 'scooter').sort((a, b) => dist(a.x, a.z, hq.door[0], hq.door[1]) - dist(b.x, b.z, hq.door[0], hq.door[1]))[0]; if (!c) { g.bus.emit('toast', { text: 'ต้องมีรถยนต์ของตัวเองก่อน (สกู๊ตเตอร์ลงแข่งไม่ได้)', icon: 'flag', tone: 'bad' }); return false; } if (!g.eco.spend(def.fee, 'ค่าสมัครแข่ง')) return false;
    if (c.fuel < 12) c.fuel = 12; if (p.place) g.exitPlace(); c.x = 7 * P + 12; c.z = P + 3.2; c.yaw = Math.PI / 2; this.enter(c); const pts = TRACK.map(q => [q[0] * P, q[1] * P] as [number, number]); let len = 0, x = c.x, z = c.z; for (const q of pts) { len += dist(x, z, q[0], q[1]);[x, z] = q; }
    this.race = { def, i: 0, t: 0, count: 3.5, pts, rival: { x: c.x, z: P - 3.2, yaw: Math.PI / 2, d: 0, done: false }, len }; g.bus.emit('race', undefined); return true;
  }
  private raceTick(dt: number) {
    const r = this.race!, c = this.driving; if (!c) return; if (r.count > 0) { const a = Math.ceil(r.count); r.count -= dt; if (Math.ceil(r.count) !== a) this.g.bus.emit('sfx', r.count > 0 ? 'beep' : 'go'); return; } r.t += dt;
    const R = r.rival; R.d += r.def.rival * dt * (0.92 + 0.08 * Math.sin(r.t)); let left = R.d, x = 7 * P + 12, z = P - 3.2; for (const q of r.pts) { const l = dist(x, z, q[0], q[1]); if (left <= l) { R.yaw = Math.atan2(q[0] - x, q[1] - z); R.x = x + (q[0] - x) * left / l; R.z = z + (q[1] - z) * left / l; left = -1; break; } left -= l;[x, z] = q; } if (left >= 0) R.done = true;
    const q = r.pts[r.i]; if (dist(c.x, c.z, q[0], q[1]) < 10) { r.i++; this.g.bus.emit('sfx', 'beep'); if (r.i >= r.pts.length) this.endRace(!R.done); }
  }
  private endRace(win: boolean) {
    const r = this.race!, g = this.g; this.race = null; g.bus.emit('race', undefined); g.stat('races'); const fin = r.i >= r.pts.length; g.needs.add({ fun: 30, energy: -8, stress: win ? -10 : 5 }); g.chars.gain('driving', 40);
    if (win) { g.eco.earn(r.def.prize, 'รางวัล' + r.def.name); g.stat('racewins'); g.s.player.fame = clamp(g.s.player.fame + 3 + r.def.need); g.rels.meet('arm', 5); g.news(`${g.s.player.name} ชนะ${r.def.name}`); g.bus.emit('sfx', 'win'); }
    g.bus.emit('dialog', { title: win ? 'เข้าเส้นชัยก่อน!' : fin ? 'แพ้แบบหายใจรดต้นคอ' : 'ออกจากการแข่ง', text: win ? `เวลา ${r.t.toFixed(1)} วินาที รับเงินรางวัล ฿${r.def.prize.toLocaleString()}` : fin ? `เวลา ${r.t.toFixed(1)} วินาที คู่แข่งถึงก่อน ลองแต่งรถหรือฝึกขับเพิ่ม` : 'ค่าสมัครไม่คืนนะ', icon: 'flag', choices: [{ label: 'ตกลง', fn: () => {} }] }); g.missions.check(); void rand; void pick;
  }
}
