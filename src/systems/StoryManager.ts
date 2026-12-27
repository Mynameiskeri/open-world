/** เนื้อเรื่องหลัก: ภารกิจเป็นบท ปลดล็อกย่านทีละย่าน (ข้อมูลอยู่ใน data/story.json) */
import { CARS, STORY } from '../core/content';
import type { Game } from '../core/Game';
import type { StoryDef, StoryStep } from '../core/types';
import { dist } from '../core/util';
import { LANDMARKS, ZONES } from '../data/bangkok';
import { LOOKS, type Ped } from './CrowdManager';
import type { P2 } from '../data/bangkok';
export class StoryManager {
  foes: Ped[] = []; car: string | null = null; private actor: Ped | null = null; private wait = 0; private spawned = -1; private cool = 0;
  constructor(private g: Game) { g.bus.on('load', () => { this.foes = []; this.car = null; this.actor = null; this.spawned = -1; this.wait = 1.2; }); g.bus.on('stat', () => (this.dirty = true)); g.bus.on('enter', () => (this.dirty = true)); }
  private dirty = true;
  get def(): StoryDef | null { return STORY[this.g.s.storyIdx] ?? null; }
  get step(): StoryStep | null { const s = this.g.s.story; return s.on ? this.def?.steps[s.step] ?? null : null; }
  /** พิกัดของรหัสสถานที่หรือแลนด์มาร์ก */
  at(id: string): P2 { const p = this.g.world.byId.get(id); if (p) return p.door; const l = LANDMARKS.find(l => l.id === id); if (l) { const r = Math.max(l.size[0], l.size[1]) / 2 + 3; return [l.at[0], l.at[1] + r]; } throw new Error('ไม่รู้จักจุด ' + id); }
  private near(id: string, k: number): P2 { const [x, z] = this.at(id), p = this.g.world.byId.get(id), a = p?.yaw ?? 0; return [x + Math.cos(a) * k + Math.sin(a) * 0.5, z - Math.sin(a) * k + Math.cos(a) * 0.5]; }
  /** จุดหมายปัจจุบัน */
  get marker(): { x: number; z: number; r: number; kind: 'giver' | 'go' | 'foe' | 'car'; label: string } | null {
    const d = this.def, s = this.g.s; if (!d) return null; if (!s.story.on) { if (this.wait > 0) return null; const [x, z] = this.near(d.at, 1.7); return { x, z, r: 2.4, kind: 'giver', label: d.giver }; } const st = this.step; if (!st) return null;
    if (st.k === 'fight' || st.k === 'chase') { const f = this.foes.find(p => !p.ko); if (f) return { x: f.x, z: f.z, r: 1.5, kind: 'foe', label: st.k === 'chase' ? 'จับให้ได้' : 'คู่ต่อสู้' }; } if (st.k === 'steal' && this.car) { const c = this.g.vehicles.loose.find(c => c.uid === this.car); if (c) return { x: c.x, z: c.z, r: 2, kind: 'car', label: 'รถเป้าหมาย' }; } if (!st.at || ['lose', 'stat', 'money', 'act', 'buyhome', 'furnish'].includes(st.k) && !st.at) return null; const [x, z] = st.k === 'talk' ? this.near(st.at, 1.7) : this.at(st.at); return { x, z, r: st.r ?? (st.k === 'deliver' ? 7 : 4), kind: 'go', label: st.text };
  }
  /** ความคืบหน้าของขั้นนี้เป็นข้อความสั้น */
  get progress(): string { const st = this.step, s = this.g.s; if (!st) return ''; if (st.k === 'fight') return `${this.foes.filter(p => p.ko).length}/${st.n ?? 1}`; if (st.k === 'stat' || st.k === 'act' || st.k === 'furnish') return `${Math.min(st.n ?? 1, Math.max(0, Math.floor(this.metric(st) - s.story.base)))}/${st.n ?? 1}`; if (st.k === 'money') return `฿${Math.max(0, Math.floor(s.player.money)).toLocaleString()}/${st.n!.toLocaleString()}`; return ''; }
  get timeLeft() { const st = this.step; return st?.time ? Math.max(0, st.time - this.g.s.story.t) : null; }
  private metric(st: StoryStep) { return st.k === 'furnish' ? this.g.missions.metric('furnbought') : this.g.missions.metric(st.k === 'act' ? 'act:' + st.act : st.stat!); }
  private absolute(st: StoryStep) { return st.k === 'stat' && ['hasjob', 'movedout', 'friends', 'met', 'cars', 'cars4', 'visited'].includes(st.stat!); }
  /** คุยกับผู้ให้ภารกิจหรือคนในเรื่อง */
  talk() {
    const g = this.g, d = this.def; if (!d) return; if (!g.s.story.on) { this.say(d.intro, d.giver, 0, () => this.begin()); return; } const st = this.step; if (st?.k === 'talk') this.say(st.say ?? [[st.who ?? d.giver, '...']], st.who ?? d.giver, 0, () => this.advance());
  }
  private say(lines: [string, string][], who: string, i: number, end: () => void) { if (i >= lines.length) return end(); const [w, t] = lines[i]; this.g.bus.emit('dialog', { title: w || who, text: t, icon: 'message-circle', speaker: w || who, choices: [{ label: i < lines.length - 1 ? 'ฟังต่อ' : 'ตกลง', fn: () => this.say(lines, who, i + 1, end) }, ...(i < lines.length - 1 ? [{ label: 'ข้าม', hint: '', fn: () => end() }] : [])] }); }
  begin() { const g = this.g, s = g.s, d = this.def!; s.story = { on: true, step: -1, t: 0, base: 0 }; this.clearActor(); g.bus.emit('banner', { title: d.title, sub: d.ch, tone: 'info' }); g.bus.emit('sfx', 'mission'); this.advance(); }
  private advance() {
    const g = this.g, s = g.s, d = this.def!; this.clearFoes(); this.spawned = -1; s.story.step++; s.story.t = 0; const st = d.steps[s.story.step]; if (!st) return this.complete(); s.story.base = ['stat', 'act', 'furnish'].includes(st.k) && !this.absolute(st) ? this.metric(st) : 0; if (st.k === 'lose' && s.wanted < (st.n ?? 2)) g.combat.setWanted(st.n ?? 2); if (st.weapon) g.combat.give(st.weapon); this.dirty = true; g.bus.emit('story', undefined); g.bus.emit('sfx', 'pop');
  }
  private complete() {
    const g = this.g, s = g.s, d = this.def!; s.story = { on: false, step: 0, t: 0, base: 0 }; s.storyIdx++; s.doneMissions.push(d.title); if (this.car) { const c = g.vehicles.loose.find(c => c.uid === this.car); if (c) c.mission = false; this.car = null; } g.stat('story'); if (d.money) g.eco.earn(d.money, 'ภารกิจ: ' + d.title); if (d.rep) s.player.rep = Math.min(100, s.player.rep + d.rep); if (d.fame) s.player.fame = Math.min(100, s.player.fame + d.fame); if (d.item) g.eco.give(d.item); if (d.weapon) g.combat.give(d.weapon); g.needs.add({ happy: 8, stress: -8 }); this.wait = 6;
    const end = () => { g.bus.emit('banner', { title: 'ภารกิจสำเร็จ', sub: `${d.title}  +฿${d.money.toLocaleString()}`, tone: 'good' }); g.bus.emit('sfx', 'passed'); if (d.unlock && !s.zones.includes(d.unlock)) this.unlock(d.unlock); g.missions.check(); g.save.auto(); }; if (d.done.length) this.say(d.done, d.giver, 0, end); else end(); g.bus.emit('story', undefined);
  }
  unlock(z: string) { const g = this.g; g.s.zones.push(z); g.bus.emit('unlock', z); g.msg('แผนที่', `ปลดล็อกย่าน ${ZONES[z].name} แล้ว ด่านกั้นถูกเปิด`); g.news(`เปิดการจราจรเข้าย่าน${ZONES[z].name}`); }
  fail(why: string) { const g = this.g, s = g.s; if (!s.story.on || (this.cool > 0)) return; const st = this.step; if (!st || ['stat', 'act', 'money', 'buyhome', 'furnish', 'enter', 'talk', 'go'].includes(st.k) && !st.time) return; this.cool = 4; this.clearFoes(); if (this.car) { g.vehicles.dropLoose(this.car); this.car = null; } s.story = { on: false, step: 0, t: 0, base: 0 }; this.wait = 4; g.bus.emit('banner', { title: 'ภารกิจล้มเหลว', sub: why, tone: 'bad' }); g.bus.emit('story', undefined); }
  private clearFoes() { for (const f of this.foes) { f.story = undefined; if (!f.ko) f.t = -1; } const l = this.g.crowd.peds; for (const f of this.foes) if (!f.ko && l.includes(f)) l.splice(l.indexOf(f), 1); this.foes = []; }
  private clearActor() { if (this.actor) { const l = this.g.crowd.peds, i = l.indexOf(this.actor); if (i >= 0) l.splice(i, 1); this.actor = null; } }
  lookOf(name: string) { const n = this.g.s.npcs.find(n => n.name.startsWith(name)); if (n) return n.look; let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return LOOKS[h % LOOKS.length]; }
  private ensureActor(name: string, at: string) { if (this.actor && (this.actor.name !== name || this.actor.story !== at)) this.clearActor(); if (this.actor && this.g.crowd.peds.includes(this.actor)) return; const [x, z] = this.near(at, 1.7), yaw = this.g.world.byId.get(at)?.yaw ?? 0; this.actor = this.g.crowd.mk('actor', this.lookOf(name), x, z, { name, story: at, yaw, fixed: { x, z, yaw }, hp: 9999 }); }
  update(dt: number) {
    const g = this.g, s = g.s, d = this.def; this.cool -= dt; if (this.wait > 0) this.wait -= dt; if (!d) return; const p = s.player, out = !p.place && !g.traffic.ride;
    if (!s.story.on) { if (this.wait <= 0) this.ensureActor(d.giver, d.at); return; } const st = this.step; if (!st) return; s.story.t += dt; if (st.time && s.story.t > st.time) return this.fail('หมดเวลา'); if (st.k === 'talk') this.ensureActor(st.who ?? d.giver, st.at!); else this.clearActor();
    const pos = st.at ? this.at(st.at) : null, close = (r: number) => !!pos && out && dist(p.x, p.z, pos[0], pos[1]) < r;
    switch (st.k) {
      case 'go': if (close(st.r ?? 5) || p.place === st.at) this.advance(); break; case 'enter': if (p.place === st.at) this.advance(); break;
      case 'steal': { if (!this.car && !this.spawnCar(st)) break; const v = g.vehicles.driving; if (v?.uid === this.car) this.advance(); else if (!g.vehicles.loose.some(c => c.uid === this.car)) { this.car = null; } break; }
      case 'deliver': { const v = g.vehicles.driving; if (this.car) { const c = v?.uid === this.car ? v : g.vehicles.loose.find(c => c.uid === this.car); if (!c) return this.fail('รถหายไปแล้ว'); if (c.dmg > 92) return this.fail('รถพังยับ'); if (v?.uid === this.car && close(st.r ?? 8)) { if (st.n !== 1) { g.vehicles.stop(); g.vehicles.forceExit(); g.vehicles.dropLoose(this.car); this.car = null; } this.advance(); } } else if (close(st.r ?? 5)) this.advance(); break; }
      case 'fight': case 'chase': { const n = st.n ?? 1, key = s.story.step; if (this.spawned !== key) { if (!out || !pos || dist(p.x, p.z, pos[0], pos[1]) > 48) break; this.spawned = key; for (let i = 0; i < n; i++) { const a = i / n * 6.28, q = { x: pos[0] + Math.cos(a) * (2 + n * 0.25), z: pos[1] + Math.sin(a) * (2 + n * 0.25) }; g.world.collide(q, 0.5); const boss = !!st.hp && i === 0; this.foes.push(st.k === 'chase' ? g.crowd.mk('runner', LOOKS[(key * 7 + i) % 48], q.x, q.z, { name: 'คนร้าย', pace: 5.2, story: 'foe', hp: st.hp ?? 30, max: st.hp ?? 30 }) : g.crowd.addThug(q.x, q.z, i, { story: 'foe', weapon: st.weapon && !boss && i % 2 ? 'knife' : st.who === 'gun' && i % 2 === 0 ? 'pistol' : i % 3 === 2 ? 'knife' : 'fist', ...(boss ? { hp: st.hp, max: st.hp, name: st.model ?? 'หัวหน้า', weapon: 'pistol' } : {}) })); } if (st.k === 'fight') g.bus.emit('speech', { who: this.foes[0].id, text: 'มาคนเดียวเหรอ ใจกล้านี่!' }); } if (this.foes.length && this.foes.every(f => f.ko)) this.advance(); else if (st.k === 'chase' && this.foes.some(f => !f.ko && dist(f.x, f.z, p.x, p.z) > 130)) this.fail('คนร้ายหนีไปได้'); break; }
      case 'lose': if (s.wanted === 0) this.advance(); break; case 'money': if (p.money >= st.n!) { g.eco.spend(st.n!, st.text, true); this.advance(); } break; case 'buyhome': if (p.home !== 'home_room' || p.owned.length) this.advance(); break;
      case 'stat': case 'act': case 'furnish': if (this.dirty) { this.dirty = false; if (this.metric(st) - s.story.base >= (st.n ?? 1)) this.advance(); } break;
    }
  }
  private spawnCar(st: StoryStep) { const [x, z] = this.at(st.at!), m = st.model ?? 'sedan', q = this.g.vehicles.curb(x, z), c = this.g.vehicles.addLoose(m, st.stat ?? '#a8323a', q.x, q.z, q.yaw, true); void CARS; this.car = c.uid; return true; }
}
