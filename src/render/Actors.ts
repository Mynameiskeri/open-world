/** ผูกคนในสถานะเกมกับโมเดลที่มองเห็น: NPC มีชื่อ คนในร้าน และฝูงชนบนถนน */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Look, Npc, WorldObj } from '../core/types';
import { angDiff, dist } from '../core/util';
import type { Ped } from '../systems/CrowdManager';
import { Character } from './Character';
import { groundY } from './City';
import { altarYaw, InteriorView, SEAT_Y, staffSpot, useSpot } from './InteriorView';
export interface Spot { key: string; uid: string; x: number; z: number; yaw: number; anim: string; seat: 'none' | 'sit' | 'lie'; seatY: number }
export interface Actor { id: string; ch: Character; x: number; z: number; yaw: number; room: boolean; act: string; spot: Spot | null; path: [number, number][]; leaving: boolean; talkT: number; faceT: number; face: number; wave: number; still: number }
export interface PedView { p: Ped; ch: Character; y: number; talkT: number }
const SITS = ['chair', 'stool', 'sofa', 'cinemaseat', 'bench_in', 'barberchair'];
export class Actors {
  map = new Map<string, Actor>(); peds = new Map<string, PedView>(); range = 78; max = 26; pedMax = 44; weapon: (id: string) => THREE.Object3D = () => new THREE.Object3D();
  constructor(private g: Game, private city: THREE.Object3D, private room: THREE.Object3D, private iv: InteriorView) {}
  clear() { for (const a of this.map.values()) a.ch.dispose(); this.map.clear(); for (const v of this.peds.values()) v.ch.dispose(); this.peds.clear(); this.g.occupied.clear(); }
  resetSlots() { for (const a of this.map.values()) if (a.room) { a.act = ''; a.spot = null; } this.occupy(); }
  private occupy() { const m = this.g.occupied; m.clear(); for (const a of this.map.values()) if (a.room && a.spot && a.spot.seat !== 'none' && !a.leaving) m.set(a.spot.uid, a.id); }
  private make(n: Npc, room: boolean): Actor { const ch = new Character(n.look, n.id.startsWith('in')), a: Actor = { id: n.id, ch, x: n.x, z: n.z, yaw: n.yaw, room, act: '', spot: null, path: [], leaving: false, talkT: 0, faceT: 0, face: 0, wave: 0, still: 0 }; ch.setLite(false); (room ? this.room : this.city).add(ch.root); this.map.set(n.id, a); return a; }
  private kill(a: Actor) { a.ch.dispose(); this.map.delete(a.id); this.occupy(); }
  speak(id: string) { const a = this.map.get(id) ?? this.peds.get(id); if (a) a.talkT = 4; }
  lookAt(id: string, x: number, z: number, t = 1.5) { const a = this.map.get(id); if (a) { a.face = Math.atan2(x - a.x, z - a.z); a.faceT = t; } }
  /** คนที่คุยได้: NPC จริงหรือคนในร้าน */
  person(id: string): Npc | undefined { return this.g.npcs.get(id) ?? this.g.crowd.indoor.find(n => n.id === id); }
  private pickSpot(n: Npc): Spot {
    const O = this.iv.objs, used = new Set<string>(); for (const a of this.map.values()) if (a.room && a.id !== n.id && a.spot) { used.add(a.spot.key); used.add(a.spot.uid); } const cur = this.g.actions.current; if (cur?.obj && !cur.obj.outdoor) used.add(cur.obj.uid);
    const mk = (o: WorldObj, s: { x: number; z: number; yaw: number }, anim: string, seat: Spot['seat'] = 'none', k = ''): Spot => ({ key: o.uid + k, uid: o.uid, ...s, anim, seat, seatY: SEAT_Y[o.def.model] ?? 0.46 }), M = (...m: string[]) => O.filter(o => m.includes(o.def.model) && !used.has(o.uid)), ran = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
    const sit = (o: WorldObj, anim: string) => mk(o, useSpot(o), anim, 'sit'), t = n.act.type, seats = M('chair', 'stool', 'sofa', 'bench_in');
    if (t === 'work') { if (n.look.topC === '#e08a1e') { const m = M('monkseat')[0]; if (m) { const s = mk(m, { x: m.x, z: m.z, yaw: m.r * Math.PI / 180 }, 'kneel'); s.seatY = 0; return s; } } const S = O.filter(o => o.def.staff && !used.has(o.uid)).sort((a, b) => +(b.def.acts.length > 1) - +(a.def.acts.length > 1)), c = O.filter(o => o.def.staff); for (const o of S.length ? [S[0]] : c.length ? [ran(c)] : []) { const desk = o.def.model === 'deskpc', p = staffSpot(o), jit = S.length ? 0 : (Math.random() - 0.5) * 1.8; return mk(o, { ...p, x: p.x + jit }, desk ? 'type' : { foodcounter: 'cook', stall: 'cook', machine: 'work', workbench: 'work', coffeecounter: 'work', barcounter: 'work', sewing: 'work' }[o.def.model] ?? 'idle', desk ? 'sit' : 'none', S.length ? '' : n.id); } const e = ran(M('hospbed', 'toolrack', 'shelf', 'bookshelf', 'djbooth', 'weights', 'crates', 'washer', 'palletrack', 'medshelf', 'chiller')); if (e) return mk(e, e.def.use === 'on' ? staffSpot(e) : useSpot(e), 'work'); }
    if (t === 'pray') { const s = ran(M('cushion', 'incense', 'rug_mat')); if (s) return mk(s, s.def.model === 'incense' ? useSpot(s) : { x: s.x, z: s.z, yaw: altarYaw(s, O) ?? s.r * Math.PI / 180 }, s.def.model === 'incense' ? 'read' : 'kneel', 'none'); }
    if (t === 'sleep') { const beds = M('bed'); if (beds.length) return mk(beds[0], useSpot(beds[0]), 'sleep', 'lie'); const s = M('sofa')[0]; if (s) return mk(s, useSpot(s), 'sleep', 'lie'); }
    if (['eat', 'drink', 'lunch', 'read'].includes(t) && seats.length) { const c = seats.filter(o => o.def.model !== 'sofa'), s = ran(c.length ? c : seats); return sit(s, t === 'read' ? 'read' : t === 'drink' ? 'drink' : this.table(s) ? 'eat' : 'idle'); }
    if (t === 'read') { const b = ran(M('bookshelf', 'magazine')); if (b) return mk(b, useSpot(b), 'read'); }
    if (t === 'watch') { const s = ran(M('cinemaseat')); if (s) return sit(s, 'idle'); } if (t === 'dance') { const f = O.find(o => o.def.model === 'dancefloor'); if (f) return mk(f, { x: f.x + (Math.random() - 0.5) * 5, z: f.z + (Math.random() - 0.5) * 4, yaw: Math.random() * 6 }, 'dance', 'none', n.id); }
    if (t === 'play') { const s = ran(M('arcademachine', 'pooltable')); if (s) return mk(s, useSpot(s), 'type'); } if (t === 'exercise') { const s = ran(M('treadmill', 'weights', 'benchpress', 'punchbag', 'yogamat')); if (s) return mk(s, useSpot(s), { treadmill: 'run', punchbag: 'box', yogamat: 'yoga' }[s.def.model] ?? 'lift'); }
    if (t === 'shop') { const s = ran(M('shelf', 'clothesrack', 'stall', 'cashier', 'chiller', 'medshelf', 'glasscase', 'magazine', 'mannequin', 'palletrack', 'timetable')); if (s) { const p = useSpot(s), a = p.yaw, j = (Math.random() - 0.5) * 0.9; return mk(s, { ...p, x: p.x + Math.cos(a) * j, z: p.z - Math.sin(a) * j }, Math.random() < 0.3 ? 'read' : 'idle', 'none', n.id); } }
    if (t === 'home' || t === 'relax') { const r = Math.random(), s = ran(seats); if (s && r < 0.6) return sit(s, ran(['idle', 'read', 'idle'])); const o = ran(M('stove', 'bookshelf', 'counter', 'tv', 'plant')); if (o) return mk(o, useSpot(o), { stove: 'cook', bookshelf: 'read', counter: 'work', plant: 'work' }[o.def.model] ?? 'idle'); }
    const [x, z] = this.iv.free(); return { key: 'free' + n.id, uid: '', x, z, yaw: Math.random() * 6, anim: 'idle', seat: 'none', seatY: 0 };
  }
  private table(s: WorldObj) { return this.iv.objs.some(o => ['table', 'barcounter', 'foodcounter', 'coffeecounter', 'counter', 'foldtable'].includes(o.def.model) && Math.abs(o.x - s.x) < o.def.size[0] / 2 + 0.9 && Math.abs(o.z - s.z) < o.def.size[1] / 2 + 0.9); }
  update(dt: number, mins: number, talk: string | null) {
    const g = this.g, p = g.s.player, inside = p.place, k = dt > 0 ? Math.max(1, Math.min(6, mins / dt)) : 1;
    if (inside) { for (const n of [...g.s.npcs, ...g.crowd.indoor]) { const here = n.place === inside && !n.travel; let a = this.map.get(n.id); if (here && !a) { const fresh = this.map.size === 0 || this.fresh; a = this.make(n, true); if (fresh) { a.act = n.act.type; a.spot = this.pickSpot(n); a.x = a.spot.x; a.z = a.spot.z; a.yaw = a.spot.yaw; } else { a.x = (Math.random() - 0.5) * 0.8; a.z = this.iv.d / 2 - 0.5; a.yaw = Math.PI; } this.occupy(); } else if (!here && a && !a.leaving) { a.leaving = true; a.spot = null; a.path = this.iv.path(a.x, a.z, 0, this.iv.d / 2 - 0.4); this.occupy(); } else if (here && a?.leaving) { a.leaving = false; a.act = ''; } } this.fresh = false; }
    else { const near = g.s.npcs.filter(n => (!n.place || g.world.byId.get(n.place)!.outdoor) && n.travel?.mode !== 'car').map(n => ({ n, d: dist(n.x, n.z, p.x, p.z) })).filter(o => o.d < this.range).sort((a, b) => a.d - b.d).slice(0, this.max), ids = new Set(near.map(o => o.n.id)); for (const a of [...this.map.values()]) if (!ids.has(a.id)) this.kill(a); for (const { n } of near) if (!this.map.has(n.id)) this.make(n, false); this.crowd(dt); }
    for (const a of [...this.map.values()]) {
      const n = this.person(a.id); if (!n) { this.kill(a); continue; } if (a.ch.look !== n.look) a.ch.relook(n.look); a.talkT -= dt; a.faceT -= dt; a.wave -= dt; const c = a.ch; let want = a.yaw, anim = 'idle', y = 0; c.seat = 'none'; c.speed = 1.6;
      if (a.room) {
        if (!a.leaving && a.act !== n.act.type) { a.act = n.act.type; a.spot = this.pickSpot(n); a.path = this.iv.path(a.x, a.z, a.spot.x, a.spot.z); this.occupy(); } a.still += dt; if (!a.leaving && a.still > 45 && ['home', 'shop', 'relax', 'play', 'exercise'].includes(n.act.type) && talk !== a.id) { a.still = 0; a.act = ''; }
        if (a.path.length && talk !== a.id) { let step = 2.1 * dt * k; while (a.path.length && step > 0) { const [x, z] = a.path[0], d = dist(a.x, a.z, x, z); if (d > 0.01) want = Math.atan2(x - a.x, z - a.z); if (d <= step) { a.x = x; a.z = z; step -= d; a.path.shift(); } else { a.x += (x - a.x) / d * step; a.z += (z - a.z) / d * step; step = 0; } } anim = 'walk'; }
        else if (a.leaving) { this.kill(a); continue; } else if (a.spot) { const s = a.spot; if (s.key[0] !== 'f' || dist(a.x, a.z, s.x, s.z) < 1.2) { a.x += (s.x - a.x) * Math.min(1, dt * 6); a.z += (s.z - a.z) * Math.min(1, dt * 6); } want = s.yaw; anim = s.anim; c.seat = s.seat; c.seatY = s.seatY; }
      } else { const dx = n.x - a.x, dz = n.z - a.z, d = Math.hypot(dx, dz); if (d > 14) { a.x = n.x; a.z = n.z; } else { const q = Math.min(1, dt * 9); a.x += dx * q; a.z += dz * q; } y = groundY(a.x, a.z); if (g.combat.npcDown.has(n.id)) { anim = 'fall'; } else if (n.travel && d > 0.02) { anim = d > 0.9 ? 'run' : 'walk'; c.speed = anim === 'run' ? 5 : 2; want = Math.atan2(dx, dz); } else { want = n.yaw; anim = n.act.type === 'festival' ? 'dance' : 'idle'; if (n.kid && n.act.type === 'relax') anim = 'dance'; } }
      if (anim !== 'fall') { if (talk === a.id || a.talkT > 0) { if (c.seat !== 'lie' && anim !== 'kneel') anim = 'talk'; } if (a.wave > 0 && c.seat === 'none') anim = 'wave'; if ((a.faceT > 0 || talk === a.id) && c.seat !== 'lie') { if (talk === a.id) a.face = Math.atan2(this.px - a.x, this.pz - a.z); if (c.seat === 'none') want = a.face; } }
      // ในอาคาร: คนที่เดินอยู่เบี่ยงหลบคนอื่น ไม่เดินทะลุกัน
      if (a.room && c.seat === 'none' && anim === 'walk') for (const o of [...this.map.values(), { id: '', x: p.x, z: p.z }]) { if (o === a) continue; const ex = a.x - o.x, ez = a.z - o.z, e = Math.hypot(ex, ez); if (e < 0.75 && e > 0.01) { const f = (0.75 - e) * Math.min(1, dt * 7), q = { x: a.x + ex / e * f + ez / e * f * 0.6, z: a.z + ez / e * f - ex / e * f * 0.6 }; this.iv.collide(q, 0.25); a.x = q.x; a.z = q.z; } }
      a.yaw += angDiff(a.yaw, want) * Math.min(1, dt * 9); c.anim = anim; if (!a.room) { const o = c.root.position.y; if (Math.abs(y - o) < 2.5) y = o + (y - o) * Math.min(1, dt * 11); } c.root.position.set(a.x, y, a.z); c.root.rotation.y = a.yaw; c.update(dt);
    }
  }
  /** ฝูงชน: ใกล้ใช้โมเดลเต็ม ไกลใช้โมเดลเบาและอัปเดตห่างขึ้น */
  private crowd(dt: number) {
    const g = this.g, p = g.s.player; this.tick++; const L = g.crowd.peds.map(q => ({ q, d: dist(q.x, q.z, p.x, p.z) - (q.state !== 'calm' || q.story ? 30 : 0) })).filter(o => o.d < 105).sort((a, b) => a.d - b.d).slice(0, this.pedMax), ids = new Set(L.map(o => o.q.id)); for (const [id, v] of this.peds) if (!ids.has(id)) { v.ch.dispose(); this.peds.delete(id); }
    let made = 0; L.forEach(({ q, d }, i) => { let v = this.peds.get(q.id); if (!v) { if (made++ > 3 && d > 25) return; const ch = new Character(q.look as Look, true); v = { p: q, ch, y: 0, talkT: 0 }; this.city.add(ch.root); this.peds.set(q.id, v); } const c = v.ch; v.talkT -= dt; const near = d < 15; c.setLite(!near); c.mesh.castShadow = d < 34; let an = q.anim; if (q.think > 0) { q.think -= dt; an = q.weapon === 'knife' ? 'slash' : 'punch'; } if (v.talkT > 0 && an === 'idle') an = 'talk'; c.anim = an; c.speed = an === 'run' ? 4.5 : q.pace; if (an === 'aim' || q.state === 'fight') { const w = q.weapon ?? 'fist'; if (w === 'fist') c.setProp(''); else c.setProp(w, () => this.weapon(w)); } else c.setProp(''); const gy = groundY(q.x, q.z); v.y = Math.abs(gy - v.y) > 2.5 ? gy : v.y + (gy - v.y) * Math.min(1, dt * 11); c.root.position.set(q.x, v.y, q.z); c.root.rotation.y = q.yaw; if (near || (this.tick + i) % (d > 45 ? 3 : 2) === 0) c.update(near ? dt : dt * (d > 45 ? 3 : 2)); });
  }
  private tick = 0; fresh = true; px = 0; pz = 0;
}
