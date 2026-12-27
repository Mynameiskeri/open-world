/** การต่อสู้แบบอาร์เคด ค่าหัว 1–5 ดาว การจับกุม และการเข้าโรงพยาบาล (ไม่มีเลือด คนที่แพ้คือสลบ) */
import type { Game } from '../core/Game';
import type { Npc } from '../core/types';
import { angDiff, chance, clamp, dist, pick, rand, short } from '../core/util';
import type { Ped } from './CrowdManager';
export interface Weapon { name: string; icon: string; price: number; dmg: number; range: number; rate: number; ammo?: number; ammoPrice?: number; heavy?: boolean; auto?: boolean; desc: string }
export const WEAPONS: Record<string, Weapon> = {
  fist: { name: 'หมัด', icon: 'hand', price: 0, dmg: 13, range: 1.9, rate: 0.42, desc: 'มวยไทยข้างถนน ฟิตเนสสูงยิ่งหนัก' }, knife: { name: 'มีดพก', icon: 'sword', price: 900, dmg: 26, range: 2.0, rate: 0.45, desc: 'เงียบ แต่ต้องประชิด' },
  pistol: { name: 'ปืนพก .38', icon: 'crosshair', price: 6500, dmg: 24, range: 32, rate: 0.36, ammo: 24, ammoPrice: 480, desc: 'ปืนเบา พกง่าย' }, smg: { name: 'ปืนกลหนัก MK-9', icon: 'crosshair', price: 32000, dmg: 17, range: 38, rate: 0.1, ammo: 90, ammoPrice: 1900, heavy: true, auto: true, desc: 'ปืนหนัก กราดได้ทั้งซอย' },
  grenade: { name: 'ระเบิดมือ', icon: 'bomb', price: 1800, dmg: 90, range: 22, rate: 0.9, ammo: 1, ammoPrice: 1800, desc: 'ถอยออกมาก่อนค่อยขว้าง' },
};
const HEAT = [0, 10, 34, 70, 120, 190];
/** กำลังไล่ล่าแต่ละดาว: [ตำรวจเดินเท้า, รถสายตรวจ (คันละ 2), รถทหาร (คันละ 5), รถถัง] */
export const FORCE = [[0, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 2, 0, 0], [0, 0, 1, 0], [0, 0, 1, 1]] as const;
export interface Fx { k: 'shot' | 'aim' | 'boom' | 'hit' | 'blast'; x: number; z: number; y: number; tx: number; tz: number; t: number }
export interface Nade { shell?: boolean; mine?: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }
export class CombatManager {
  fx: Fx[] = []; nades: Nade[] = []; cd = 0; swing = 0; seen = 0; hidden = 0; arrest = 0; down = 0; dead = 0; private sent = [0, 0, 0, 0]; private lull = 1.5; private spawnT = 0; private regen = 0; private taxiT = 0; npcDown = new Map<string, number>();
  constructor(private g: Game) { g.bus.on('load', () => { this.fx = []; this.nades = []; this.arrest = this.down = this.dead = 0; this.npcDown.clear(); this.sent = [0, 0, 0, 0]; this.lull = 1.5; }); }
  get w() { return WEAPONS[this.g.s.weapon]; } get list() { return ['fist', ...Object.keys(WEAPONS).filter(k => k !== 'fist' && this.g.s.weapons[k])]; }
  get sacred() { const p = this.g.s.player; return p.place ? this.g.world.byId.get(p.place)!.type === 'temple' : this.g.world.isSacred(p.x, p.z); }
  get busyDown() { return this.down > 0 || this.dead > 0; }
  cycle(d = 1) { const l = this.list, i = l.indexOf(this.g.s.weapon); this.equip(l[(i + d + l.length) % l.length]); }
  equip(id: string) { if (id !== 'fist' && !this.g.s.weapons[id]) return; if (id !== 'fist' && this.sacred) { this.g.bus.emit('toast', { text: 'ในเขตวัดห้ามใช้อาวุธ', icon: 'flower-2', tone: 'bad' }); id = 'fist'; } this.g.s.weapon = id; this.g.bus.emit('weapon', id); }
  buy(id: string) { const W = WEAPONS[id], g = this.g, have = !!g.s.weapons[id]; if (!g.eco.spend(g.eco.price(have || id === 'grenade' ? W.ammoPrice ?? W.price : W.price), have ? 'กระสุน' : W.name)) return false; g.s.weapons[id] = (g.s.weapons[id] ?? 0) + (W.ammo ?? 1); g.stat('weaponbought'); g.bus.emit('weapon', id); g.bus.emit('sfx', 'reload'); return true; }
  give(id: string) { this.g.s.weapons[id] = (this.g.s.weapons[id] ?? 0) + (WEAPONS[id].ammo ?? 1); this.g.bus.emit('weapon', id); }
  /** เป้าที่ดีที่สุดด้านหน้า */
  aim(range: number, cone = 0.9): { p?: Ped; n?: Npc; x: number; z: number; d: number } | null {
    const pl = this.g.s.player; let b: { p?: Ped; n?: Npc; x: number; z: number; d: number } | null = null, bs = 1e9; const t = (x: number, z: number, o: { p?: Ped; n?: Npc }, pri: number) => { const d = dist(x, z, pl.x, pl.z); if (d > range) return; const a = Math.abs(angDiff(pl.yaw, Math.atan2(x - pl.x, z - pl.z))); if (a > (d < 2.4 ? 1.9 : cone)) return; const s = d * (1 + a) - pri; if (s < bs) { bs = s; b = { ...o, x, z, d }; } };
    for (const p of this.g.crowd.peds) if (p.role !== 'actor' && !p.ko && !(p.state === 'down' && range < 4)) t(p.x, p.z, { p }, p.role === 'thug' || p.role === 'cop' || p.role === 'runner' ? 14 : 0); if (range < 4) for (const n of this.g.npcs.near(range)) if (!n.kid && !this.npcDown.has(n.id)) t(n.x, n.z, { n }, 0); return b;
  }
  attack(): boolean {
    const g = this.g, s = g.s, p = s.player; if (this.cd > 0 || this.busyDown || p.place || g.traffic.ride || g.actions.current?.phase === 'do') return false; if (this.sacred) { this.cd = 1; g.bus.emit('toast', { text: 'ในเขตวัด สงบใจไว้ก่อน ใช้กำลังไม่ได้', icon: 'flower-2', tone: 'bad' }); return false; } let id = s.weapon; const drv = g.vehicles.driving; if (drv && drv.model === 'tank') { this.cd = 1.6; this.swing = 0; this.shell(drv.x, drv.z, drv.x + Math.sin(drv.yaw) * 34, drv.z + Math.cos(drv.yaw) * 34, true); this.crime(25, 'ยิงปืนใหญ่กลางเมือง'); return true; } if (drv && (id === 'fist' || id === 'knife' || id === 'grenade')) return false; if (WEAPONS[id].ammo && !(s.weapons[id] > 0)) { g.bus.emit('sfx', 'click'); g.bus.emit('toast', { text: 'กระสุนหมด', icon: 'crosshair', tone: 'bad' }); delete s.weapons[id]; this.equip('fist'); this.cd = 0.5; return false; }
    const W = WEAPONS[id]; this.cd = W.rate; this.swing = Math.max(0.3, W.rate); const t = this.aim(W.range, W.ammo ? 0.75 : 1.2); if (t && !drv) p.yaw = Math.atan2(t.x - p.x, t.z - p.z); const hx = Math.sin(p.yaw), hz = Math.cos(p.yaw), pow = (W.ammo ? 1 : 1 + g.chars.level('fitness') * 0.07);
    if (id === 'grenade') { s.weapons.grenade--; if (!s.weapons.grenade) { delete s.weapons.grenade; } const d = t ? clamp(t.d, 6, 22) : 13; this.nades.push({ x: p.x, y: 1.6, z: p.z, vx: hx * d * 0.95, vy: 5.2, vz: hz * d * 0.95, t: 1.6 }); g.bus.emit('sfx', 'whoosh'); if (!s.weapons.grenade) this.equip('fist'); return true; }
    if (W.ammo) { s.weapons[id]--; const miss = t ? rand(-0.4, 0.4) : 0, tx = t ? t.x + miss : p.x + hx * W.range, tz = t ? t.z + miss : p.z + hz * W.range; this.fx.push({ k: 'shot', x: p.x + hx * 0.7, z: p.z + hz * 0.7, y: 1.3, tx, tz, t: 0.09 }); g.bus.emit('sfx', id === 'smg' ? 'smg' : 'gun'); g.crowd.scare(p.x, p.z, 45); g.traffic.scare(p.x, p.z); this.crime(4, 'ยิงปืนในที่สาธารณะ'); if (t && chance(0.92 - t.d / W.range * 0.35)) this.hurt(t, W.dmg * pow, hx, hz); g.bus.emit('weapon', id); return true; }
    g.bus.emit('sfx', 'whoosh'); if (t) { this.hurt(t, W.dmg * pow * rand(0.85, 1.2), hx, hz); g.chars.gain('fitness', 1.5); } return true;
  }
  private hurt(t: { p?: Ped; n?: Npc; x: number; z: number }, dmg: number, hx: number, hz: number) {
    const g = this.g; this.fx.push({ k: 'hit', x: t.x, z: t.z, y: 1.2, tx: 0, tz: 0, t: 0.25 }); if (t.p) { const p = t.p, foe = p.role === 'thug' || p.role === 'runner'; if (p.role === 'cop') this.crime(16, 'ทำร้ายเจ้าหน้าที่'); else if (!foe) this.crime(8, 'ทำร้ายร่างกาย'); const big = dmg > 20 || p.hp - dmg <= 0 || chance(0.35) || p.role === 'runner'; if (big) g.crowd.knock(p, hx, hz, dmg); else { p.hp -= dmg; p.x += hx * 0.3; p.z += hz * 0.3; g.bus.emit('sfx', 'hit'); if (p.state !== 'fight') { p.state = p.role === 'walk' && chance(0.35) ? 'fight' : 'flee'; p.t = 9; p.kx = t.x - hx; p.kz = t.z - hz; p.weapon ??= 'fist'; } } }
    else if (t.n) this.dropNpc(t.n, hx, hz, 'ถูกคุณทำร้าย', -35);
  }
  /** NPC มีชื่อถูกชน/ต่อย: ล้มแล้วลุก */
  dropNpc(n: Npc, hx: number, hz: number, why: string, f: number) { const g = this.g; if (n.kid || this.npcDown.has(n.id)) return; this.npcDown.set(n.id, 5); n.x += hx * 1.4; n.z += hz * 1.4; g.bus.emit('sfx', 'hit'); g.rels.change(n.id, f, 0, why); g.s.player.rep = clamp(g.s.player.rep - 3); this.crime(9, why); g.bus.emit('speech', { who: n.id, text: pick(['โอ๊ย! ทำบ้าอะไรเนี่ย', 'เราเคยเป็นเพื่อนกันนะ!', 'ฉันจะแจ้งความ!']) }); void short; }
  /** คนขับ NPC ชน NPC: ล้มแล้วลุก ไม่เกี่ยวกับผู้เล่น */
  bumpNpc(n: Npc, hx: number, hz: number) { if (this.npcDown.has(n.id)) return; this.npcDown.set(n.id, n.kid ? 2.5 : 5); this.g.crowd.shove(n, hx * 1.6, hz * 1.6); n.mood = clamp(n.mood - 12); this.g.bus.emit('sfx', 'hit'); this.g.bus.emit('speech', { who: n.id, text: pick(['โอ๊ย! ขับรถยังไงเนี่ย', 'มองทางด้วยสิ!', 'ใครก็ได้ จดทะเบียนไว้ที!']) }); }
  onKO(p: Ped) { const g = this.g; if (p.role === 'cop') this.crime(22, 'ทำร้ายเจ้าหน้าที่'); else if (p.role !== 'thug' && p.role !== 'runner') { this.crime(12, 'ทำร้ายคนจนสลบ'); g.s.player.rep = clamp(g.s.player.rep - 2); } else g.stat('thugs'); g.stat('ko'); if (!p.robbed && chance(0.6)) { p.robbed = true; const v = Math.round(rand(20, 180)); g.eco.earn(v, 'เงินที่ตกอยู่'); } }
  // ── คดี ──
  crime(n: number, why: string) {
    const g = this.g, s = g.s, p = s.player; if (p.place) return this.addHeat(n, why); const seen = g.crowd.peds.some(q => q.role === 'cop' && dist(q.x, q.z, p.x, p.z) < 60), wit = g.crowd.peds.filter(q => !q.ko && q.role !== 'thug' && q.role !== 'runner' && dist(q.x, q.z, p.x, p.z) < 34).length; if (!seen && !wit && !s.wanted) return; this.addHeat(n * (seen ? 1.6 : 1) * (s.wanted ? 0.7 : 1), why);
  }
  addHeat(n: number, why: string) { const s = this.g.s; if (this.dead) return; s.heat = Math.min(230, s.heat + n); let l = 0; while (l < 5 && s.heat >= HEAT[l + 1]) l++; if (l > s.wanted) { s.wanted = l; this.hidden = 0; this.g.bus.emit('wanted', l); this.g.bus.emit('toast', { text: `ค่าหัว ${l} ดาว: ${why}`, icon: 'siren', tone: 'bad' }); this.g.stat('crimes'); if (l > (s.stats.maxstars ?? 0)) s.stats.maxstars = l; } this.hidden = 0; }
  setWanted(l: number) { const s = this.g.s; l = clamp(l, 0, 5); s.wanted = l; s.heat = HEAT[l]; this.hidden = 0; this.arrest = 0; this.g.bus.emit('wanted', l); }
  /** จ่ายสินบน/ทนายลบดาว */
  clearCost() { return Math.round(this.g.s.wanted ** 1.6 * 900); }
  // ── ผู้เล่นเจ็บ ──
  hurtPlayer(d: number, hx = 0, hz = 0, fall = false) { const g = this.g, p = g.s.player; if (this.dead || g.traffic.ride || g.s.god) return; if (p.armor > 0) { const a = Math.min(p.armor, d * 0.7); p.armor -= a; d -= a; } p.hp = clamp(p.hp - d); this.regen = -7; g.bus.emit('hurt', d); if (g.actions.current) g.actions.clear(); if (fall && !g.vehicles.driving) { this.down = 1.7; this.kx = hx * 5; this.kz = hz * 5; } if (p.hp <= 0) this.wasted(); }
  kx = 0; kz = 0;
  runOver(v: number, hx: number, hz: number) { if (this.busyDown) return; this.g.bus.emit('sfx', 'crash'); this.g.stat('hitbycar'); this.hurtPlayer(v * 2.6, hx, hz, true); if (!this.dead) this.g.bus.emit('toast', { text: 'โดนรถชน! ข้ามถนนระวังหน่อย', icon: 'ambulance', tone: 'bad' }); }
  private wasted() { const g = this.g; this.dead = 3.2; this.down = 0; g.vehicles.forceExit(); g.bus.emit('banner', { title: 'หมดสติ', sub: 'รถพยาบาลกำลังพาไปโรงพยาบาลใกล้ที่สุด', tone: 'bad' }); g.bus.emit('sfx', 'wasted'); }
  hospital(why: string, fee0 = 1200) {
    const g = this.g, p = g.s.player, at = g.traffic.pos(), h = g.world.near('hospital', at[0], at[1]) ?? g.world.byId.get('hospital')!, fee = Math.min(Math.max(p.money, 0), fee0); this.dead = 0; g.s.wasted++; this.setWanted(0); g.time.advance(300); Object.assign(p.needs, { energy: Math.max(p.needs.energy, 60), hunger: Math.max(p.needs.hunger, 45), bladder: 60 }); p.hp = 70; p.health = Math.max(p.health, 45); p.drunk = 0; g.story.fail('คุณหมดสติ'); if (fee) g.eco.spend(fee, 'ค่ารักษาฉุกเฉิน', true); g.crowd.peds = g.crowd.peds.filter(q => q.role !== 'cop'); g.enterPlace(h.id, true); g.bus.emit('collapse', why);
    g.bus.emit('dialog', { title: 'ตื่นที่' + h.name, text: `${why} หลับไปห้าชั่วโมง เสียค่ารักษา ฿${fee}`, icon: 'hospital', choices: [{ label: 'ค่อย ๆ ลุกขึ้น', fn: () => {} }] });
  }
  busted() {
    const g = this.g, p = g.s.player, l = Math.max(1, g.s.wanted), h = g.world.near('police', p.x, p.z) ?? g.world.byId.get('police_phy')!, fine = Math.min(Math.max(0, p.money), Math.round(500 * l ** 1.5)); g.vehicles.forceExit(); g.s.busted++; this.setWanted(0); g.s.weapons = {}; g.s.weapon = 'fist'; g.bus.emit('weapon', 'fist'); p.rep = clamp(p.rep - 2 * l); g.story.fail('คุณถูกจับ'); g.time.advance(120 + l * 90); if (fine) g.eco.spend(fine, 'ค่าประกันตัว', true); g.crowd.peds = g.crowd.peds.filter(q => q.role !== 'cop'); g.enterPlace(h.id, true); g.bus.emit('banner', { title: 'ถูกจับ!', sub: h.name, tone: 'bad' }); g.bus.emit('sfx', 'wasted');
    g.bus.emit('dialog', { title: 'โดนรวบ', text: `นอนห้องขัง ${Math.round(2 + l * 1.5)} ชั่วโมง เสียค่าประกัน ฿${fine.toLocaleString()} อาวุธทั้งหมดถูกยึด`, icon: 'siren', choices: [{ label: 'เดินออกจากโรงพัก', fn: () => {} }] });
  }
  /** สมองของตำรวจ/นักเลงที่กำลังสู้ */
  foe(p: Ped, dt: number) {
    const g = this.g, pl = g.s.player, drv = g.vehicles.driving, d = dist(p.x, p.z, pl.x, pl.z), a = Math.atan2(pl.x - p.x, pl.z - p.z); if (p.role === 'cop' && p.unit && !this.busyDown) { const c = g.traffic.cars.find(c => c.id === p.unit); if (c && (drv && Math.abs(g.vehicles.v) > 4 ? d > 15 : d > 46)) { const e = dist(p.x, p.z, c.x, c.z); if (e < 3.4 || d > 62) { c.crew = (c.crew ?? 0) + 1; g.crowd.peds.splice(g.crowd.peds.indexOf(p), 1); return; } g.crowd.move(p, Math.atan2(c.x - p.x, c.z - p.z), 5, dt); p.anim = 'run'; return; } } if (p.role === 'cop' && !g.s.wanted) { p.state = 'calm'; p.role = 'walk'; p.edge = undefined; return; } if (p.role === 'walk' && (p.t -= dt) < 0) { p.state = 'flee'; p.t = 4; return; } if (d > 70) { p.anim = 'idle'; return; }
    const W = WEAPONS[p.weapon ?? 'fist'], gun = !!W.ammo && !(p.role === 'cop' && g.s.wanted < 3), hold = gun ? 13 : drv ? 2.4 : 1.35; if (d > hold) { this.g.crowd.move(p, a, Math.min(p.pace, 5.2), dt); p.anim = 'run'; } else { p.yaw += angDiff(p.yaw, a) * Math.min(1, dt * 9); p.v = 0; p.anim = gun ? 'aim' : 'guard'; }
    for (const q of g.crowd.peds) if (q !== p && q.state === 'fight') { const e = dist(p.x, p.z, q.x, q.z); if (e < 0.9 && e > 0.01) { p.x += (p.x - q.x) / e * dt * 1.6; p.z += (p.z - q.z) / e * dt * 1.6; } }
    if (this.busyDown) return; if (p.role === 'cop' && g.s.wanted < 3 && !gun) { if (d < 2.6 && (!drv || Math.abs(g.vehicles.v) < 2)) this.arresting = true; return; }
    if (p.cd > 0) return; if (gun && d < 26) { p.cd = p.weapon === 'smg' ? rand(0.35, 0.9) : rand(0.9, 1.6); p.anim = 'aim'; this.fireAt(p.x + Math.sin(a) * 0.7, p.z + Math.cos(a) * 0.7, 1.3, p.weapon!, d); } else if (!gun && d < 1.9 && !drv) { p.cd = rand(0.8, 1.5); p.anim = 'punch'; p.think = 0.3; g.bus.emit('sfx', 'whoosh'); if (chance(0.62)) { this.hurtPlayer(p.weapon === 'knife' ? 11 : 6.5, Math.sin(a), Math.cos(a), chance(0.08)); g.bus.emit('sfx', 'hit'); } }
  }
  arresting = false;
  /** ยิงใส่ผู้เล่นหนึ่งนัด แม่นน้อยลงเมื่อไกลหรือวิ่งอยู่ */
  fireAt(x: number, z: number, y: number, w: string, d: number) { const g = this.g, pl = g.s.player, drv = g.vehicles.driving; this.fx.push({ k: 'shot', x, z, y, tx: pl.x + rand(-1, 1), tz: pl.z + rand(-1, 1), t: 0.09 }); g.bus.emit('sfx', 'gun'); if (!chance(clamp(0.62 - d * 0.018 - g.playerSpeed * 0.045 - (drv ? 0.2 : 0), 0.06, 0.6))) return; if (drv) { drv.dmg = clamp(drv.dmg + 2); this.hurtPlayer(2.5); } else this.hurtPlayer(w === 'smg' ? 4 : 7); }
  /** กระสุนปืนใหญ่ บินเป็นวิถีโค้งต่ำ */
  shell(x: number, z: number, tx: number, tz: number, mine: boolean) { const d = dist(x, z, tx, tz) || 1, T = Math.max(0.25, d / 48), hx = (tx - x) / d, hz = (tz - z) / d; this.nades.push({ shell: true, mine, x: x + hx * 4, y: 2, z: z + hz * 4, vx: (tx - x - hx * 4) / T, vy: 5.5 * T - 2 / T, vz: (tz - z - hz * 4) / T, t: T }); this.fx.push({ k: 'hit', x: x + hx * 4.4, z: z + hz * 4.4, y: 2, tx: 0, tz: 0, t: 0.25 }); this.g.bus.emit('sfx', 'boom'); }
  /** จัดกำลังตามจำนวนดาว ส่งครั้งเดียวต่อระลอก กำลังเสริมมาหลังจากพักหนึ่ง */
  private dispatch(dt: number) {
    const g = this.g, s = g.s, l = s.wanted, F = FORCE[l], T = g.traffic, P = g.crowd.peds, army = l >= 4, men = () => P.filter(q => q.role === 'cop' && !q.ko), units = () => T.cars.filter(c => c.kind === 'cop');
    // หน่วยผิดประเภทถอนตัว
    for (const q of men()) if (!!q.army !== army || l > 1 && !q.unit) { q.role = 'walk'; q.state = 'calm'; q.edge = undefined; q.unit = undefined; q.name = 'เจ้าหน้าที่'; } for (const c of units()) if (!!c.army !== army || c.model === 'tank' && !F[3]) T.retire(c);
    const pol = units().filter(c => c.model === 'police'); if (pol.length > F[1]) { const p = s.player, c = pol.sort((a, b) => dist(b.x, b.z, p.x, p.z) - dist(a.x, a.z, p.x, p.z))[0]; for (const q of men()) if (q.unit === c.id) { q.role = 'walk'; q.state = 'calm'; q.edge = undefined; q.unit = undefined; } T.retire(c); }
    // ลูกทีมสลบหมด รถกลายเป็นรถร้าง
    for (const c of units()) if (c.model !== 'tank' && !c.crew && !men().some(q => q.unit === c.id)) { T.drop(c); g.vehicles.addLoose(c.model, c.color, c.x, c.z, c.yaw); }
    const U = units(), alive = men().length + U.reduce((a, c) => a + (c.crew ?? 0), 0) + U.filter(c => c.model === 'tank').length; if (l === 1) this.sent = [this.sent[0], 0, 0, 0]; else this.sent[0] = 0; if (army) this.sent[1] = 0; else this.sent[2] = this.sent[3] = 0; const quota = F.reduce<number>((a, n, i) => a + (this.sent[i] < n ? 1 : 0), 0);
    if (!alive && !quota) { this.sent = [0, 0, 0, 0]; this.lull = 15 - l; } if ((this.lull -= dt) > 0 || (this.spawnT -= dt) > 0 || this.hidden > 5 || g.traffic.ride) return; this.spawnT = 1.6; const i = F.findIndex((n, i) => this.sent[i] < n); if (i < 0) return;
    const h = this.spawnPoint(i ? 62 : 26, i ? 120 : 44); if (!h) return; this.sent[i]++; if (!i) g.crowd.addCop(h[0], h[1]); else T.addCop(h[0], h[1], i === 1 ? 'police' : i === 2 ? 'army' : 'tank', i === 1 ? 2 : i === 2 ? 5 : 0);
  }
  update(dt: number) {
    const g = this.g, s = g.s, p = s.player; this.cd -= dt; this.swing -= dt; for (const f of this.fx) f.t -= dt; this.fx = this.fx.filter(f => f.t > 0); for (const [k, v] of this.npcDown) v - dt <= 0 ? this.npcDown.delete(k) : this.npcDown.set(k, v - dt);
    if (this.dead > 0) { this.dead -= dt; if (this.dead <= 0) this.hospital('บาดเจ็บหนักจนหมดสติ'); return; } if (this.down > 0) { this.down -= dt; const q = { x: p.x + this.kx * dt, z: p.z + this.kz * dt }; g.world.collide(q, 0.3, p); p.x = q.x; p.z = q.z; const f = Math.exp(-dt * 4); this.kx *= f; this.kz *= f; }
    if ((this.regen += dt) > 0 && p.hp < 100 && p.needs.hunger > 20) p.hp = Math.min(p.hp < 50 ? 50 : 100, p.hp + dt * (p.hp < 50 ? 2.4 : 0.7)); if (this.sacred && s.weapon !== 'fist') { this.equip('fist'); g.bus.emit('toast', { text: 'เข้าเขตวัด เก็บอาวุธอัตโนมัติ', icon: 'flower-2' }); }
    for (const n of [...this.nades]) { n.t -= dt; n.x += n.vx * dt; n.z += n.vz * dt; n.y += n.vy * dt; n.vy -= 11 * dt; if (n.y < 0.12 && !n.shell) { n.y = 0.12; n.vy *= -0.35; n.vx *= 0.4; n.vz *= 0.4; } if (n.t < 0) { this.nades.splice(this.nades.indexOf(n), 1); this.explode(n.x, n.z, n.mine !== false, n.shell && !n.mine ? 0.62 : 1); } }
    // หลบในอาคารช่วยให้คดีเย็นลง แต่ช้ากว่าหนีพ้นสายตา
    if (p.place) { this.arrest = 0; if (!s.wanted) s.heat = Math.max(0, s.heat - dt * 0.6); else if ((this.hidden += dt * 0.5) > 9 + s.wanted * 5) { this.setWanted(s.wanted - 1); g.bus.emit('toast', { text: s.wanted ? `เรื่องเริ่มเงียบ เหลือ ${s.wanted} ดาว` : 'ตำรวจเลิกตามแล้ว', icon: 'siren', tone: 'good' }); if (!s.wanted) g.stat('escapes'); } return; } const cops = g.crowd.peds.filter(q => q.role === 'cop' && !q.ko), cars = g.traffic.cars.filter(c => c.kind === 'cop');
    if (this.arresting && s.wanted && !this.busyDown) { this.arrest += dt; if (this.arrest > 2.2) { this.arrest = 0; this.arresting = false; return this.busted(); } } else this.arrest = Math.max(0, this.arrest - dt * 1.5); this.arresting = false;
    if (!s.wanted) { s.heat = Math.max(0, s.heat - dt * 0.6); this.sent = [0, 0, 0, 0]; this.lull = 1.5; return; }
    const near = Math.min(...cops.map(q => dist(q.x, q.z, p.x, p.z)), ...cars.map(c => dist(c.x, c.z, p.x, p.z) + 6), 999), hide = near > 26 + s.wanted * 7; if (hide) { this.hidden += dt; const need = 9 + s.wanted * 5; if (this.hidden > need) { this.setWanted(s.wanted - 1); g.bus.emit('toast', { text: s.wanted ? `ตำรวจเริ่มคลาดสายตา เหลือ ${s.wanted} ดาว` : 'หนีพ้นแล้ว', icon: 'siren', tone: 'good' }); if (!s.wanted) g.stat('escapes'); } } else { this.hidden = 0; this.seen = 1; }
    this.dispatch(dt); for (const c of cars) if (c.aim) this.fx.push({ k: 'aim', x: c.x, z: c.z, y: 2, tx: c.aim[0], tz: c.aim[1], t: 0.02 });
    if ((this.taxiT -= dt) < 0 && near < 90) { this.taxiT = 1.15; g.bus.emit('sfx', 'siren'); }
  }
  private spawnPoint(a: number, b: number): [number, number] | null { const p = this.g.s.player, W = this.g.world; for (let i = 0; i < 14; i++) { const t = rand(6.28), r = rand(a, b), h = W.net.nearest(p.x + Math.cos(t) * r, p.z + Math.sin(t) * r); if (h && !h.e.bridge && dist(h.x, h.z, p.x, p.z) > a * 0.8) return [h.x + h.tz * 2, h.z - h.tx * 2]; } return null; }
  explode(x: number, z: number, mine: boolean, pow = 1) {
    const g = this.g, p = g.s.player; this.fx.push({ k: 'boom', x, z, y: 0.6, tx: 0, tz: 0, t: 0.7 }); g.bus.emit('sfx', 'boom'); g.crowd.scare(x, z, 60); g.traffic.scare(x, z, 70); if (mine) this.crime(20, 'วางระเบิดกลางเมือง'); for (const q of g.crowd.peds) { const d = dist(q.x, q.z, x, z); if (d < 7 && q.role !== 'actor') g.crowd.knock(q, (q.x - x) / (d || 1), (q.z - z) / (d || 1), 95 * pow * (1 - d / 9), mine); } for (const n of g.npcs.near(60)) { const d = dist(n.x, n.z, x, z); if (d < 6) if (!mine) this.bumpNpc(n, (n.x - x) / (d || 1), (n.z - z) / (d || 1)); else this.dropNpc(n, (n.x - x) / (d || 1), (n.z - z) / (d || 1), 'โดนระเบิดของคุณ', -60); }
    for (const c of [...g.traffic.cars]) if (c.y === undefined && c.kind !== 'ride' && dist(c.x, c.z, x, z) < (mine ? 6 : 3)) { if (c.kind === 'cop' && !mine) continue; if (c.model === 'tank' && (c.hp = (c.hp ?? 3) - 1) > 0) { g.bus.emit('toast', { text: `รถถังเสียหาย เหลือเกราะ ${c.hp} ชั้น`, icon: 'shield', tone: 'info' }); continue; } if (c.kind === 'cop') { c.crew = 0; this.crime(20, 'ทำลายรถเจ้าหน้าที่'); } g.traffic.drop(c); this.fx.push({ k: 'blast', x: c.x, z: c.z, y: 0.6, tx: 0, tz: 0, t: 1.2 }); } const d = dist(p.x, p.z, x, z); if (d < 7) { if (g.vehicles.driving) g.vehicles.driving.dmg = clamp(g.vehicles.driving.dmg + 60 * (1 - d / 8)); this.hurtPlayer(75 * pow * (1 - d / 8), (p.x - x) / (d || 1), (p.z - z) / (d || 1), true); }
  }
}
