/** คิวการกระทำ: เดินไปหาวัตถุ → ทำกิจกรรม → ผลลัพธ์ (แนวคิดคิวแบบเกมจำลองชีวิตบนมือถือยุคแรก) */
import { ACTS, ITEMS } from '../core/content';
import type { Game } from '../core/Game';
import type { ActivityDef, Dict, WorldObj } from '../core/types';
import { chance, clamp, irand, rand } from '../core/util';
export interface Running { id: string; label: string; icon: string; anim: string; mins: number; left: number; need: Dict; skill?: [string, number]; ff: number; obj?: WorldObj; phase: 'walk' | 'do'; def?: ActivityDef; onDone?: (full: boolean) => void; tick?: (r: Running) => void; ticked?: boolean }

export class ActionManager {
  current: Running | null = null; queue: Running[] = []; autoArrive = false; idle = 0;
  constructor(private g: Game) {}
  get busy() { return !!this.current; }
  get ff() { return this.current?.phase === 'do' ? this.current.ff : 1; }

  /** เหตุผลที่ทำไม่ได้ หรือ null */
  why(id: string): string | null {
    const d = ACTS[id], p = this.g.s.player;
    if (d.cost && p.money < this.g.eco.price(d.cost)) return `เงินไม่พอ (฿${this.g.eco.price(d.cost)})`;
    if (d.minSkill && this.g.chars.level(d.minSkill[0]) < d.minSkill[1]) return `ต้องมีทักษะระดับ ${d.minSkill[1]}`;
    if (d.consume && !p.inv[d.consume]) return `ไม่มี${ITEMS[d.consume].name}`;
    if (id === 'busk' && !p.inv.guitar_item) return 'ต้องมีกีตาร์พกพา (ซื้อที่พลาซ่า)';
    if (id === 'fish' && !p.inv.rod && !p.inv.rod_pro) return 'ต้องมีคันเบ็ด (ซื้อที่พลาซ่า)';
    if (id === 'cook' && !this.g.eco.cookable().length) return 'วัตถุดิบไม่พอ';
    if (id === 'eatmeal' && !this.g.eco.edible().length) return 'ไม่มีอาหารในกระเป๋า';
    if (id === 'work') { const r = this.g.career.canWork(); if (r) return r; }
    if ((id === 'swim' || id === 'sunbathe') && this.g.weather.wet) return 'ฝนตก ลมแรง ลงหาดไม่ได้';
    if (id === 'sleep' && p.needs.energy > 90) return 'ยังไม่ง่วงเลย';
    if (id === 'playkid' && !this.g.npcs.kids().length) return 'ยังไม่มีลูกในบ้าน';
    if (id === 'askraise' && !p.job) return 'ยังไม่มีงานประจำ';
    return null;
  }
  request(id: string, obj?: WorldObj) {
    const why = this.why(id); if (why) { this.g.bus.emit('toast', { text: why, icon: 'circle-alert', tone: 'bad' }); return false; }
    if (this.queue.length >= 4) { this.g.bus.emit('toast', { text: 'คิวเต็มแล้ว', icon: 'list' }); return false; }
    const d = ACTS[id]; const tier = obj?.def.tier ?? 2, q = 0.75 + tier * 0.15;
    const need: Dict = {}; for (const k in d.need) { let v = d.need[k]; if (v > 0 && 'comfort energy fun'.includes(k)) v *= q; if (id === 'box' && k === 'stress' && this.g.has('hothead')) v *= 1.5; if (this.g.has('lazy') && 'nap sit sleep'.includes(id)) v *= 1.2; need[k] = v; }
    this.push({ id, label: d.label, icon: d.icon, anim: d.anim, mins: d.mins, left: d.mins, need, skill: d.skill, ff: d.ff ?? 1, obj, phase: 'walk', def: d });
    return true;
  }
  push(r: Running) { if (this.current) { this.queue.push(r); } else this.begin(r); this.g.bus.emit('actionStart', undefined); }
  /** กิจกรรมเฉพาะกิจ เริ่มทันทีตรงที่ยืน */
  run(o: { id: string; label: string; icon: string; anim: string; mins: number; need?: Dict; skill?: [string, number]; ff?: number; obj?: WorldObj; onDone?: (full: boolean) => void; tick?: (r: Running) => void }) {
    this.current = { ...o, left: o.mins, need: o.need ?? {}, ff: o.ff ?? 1, phase: 'do' }; this.idle = 0; this.g.bus.emit('actionStart', undefined);
  }
  /** เดินไปหาที่นั่งว่างก่อนกิน ถ้ามี */
  runSeated(o: Parameters<ActionManager['run']>[0]) {
    const pl = this.g.s.player.place, seats = pl ? this.g.world.objectsIn(pl).filter(s => ['chair', 'stool', 'sofa'].includes(s.def.model)) : []; const busy = pl ? this.g.s.npcs.filter(n => n.place === pl && ['eat', 'drink', 'lunch'].includes(n.act.type)).length : 0;
    const seat = seats[Math.min(busy, seats.length - 1)]; if (!seat) return this.run(o); const r: Running = { ...o, left: o.mins, need: o.need ?? {}, ff: o.ff ?? 1, phase: 'walk', obj: seat }; this.idle = 0; this.current = r; if (this.autoArrive) this.arrive(); this.g.bus.emit('actionStart', undefined);
  }
  private begin(r: Running) { this.current = r; this.idle = 0; if (!r.obj || this.autoArrive) this.arrive(); }
  arrive() {
    const r = this.current; if (!r || r.phase === 'do') return; const d = r.def;
    if (d) {
      const why = this.why(r.id); if (why) { this.g.bus.emit('toast', { text: why, icon: 'circle-alert', tone: 'bad' }); return this.next(); }
      if (d.start) { const obj = r.obj; this.current = null; this.start(d.start, r, obj); if (!this.current) this.next(); return; }
      if (d.cost) this.g.eco.spend(this.g.eco.price(d.cost), d.label);
      if (d.consume) this.g.eco.take(d.consume, 1);
    }
    r.phase = 'do'; this.g.bus.emit('actionStart', undefined);
  }
  private start(s: string, r: Running, obj?: WorldObj) {
    const [k, arg] = s.split(':');
    if (k === 'work') this.g.career.askShift(obj); else if (k === 'raise') this.g.career.askRaise(); else if (k === 'fish') this.g.bus.emit('open', { what: 'fish' });
    else if (k === 'refuel') this.g.vehicles.refuel(); else if (k === 'bills') this.g.eco.payBills(); else this.g.bus.emit('open', { what: k, arg });
    void r;
  }
  update(m: number) {
    const r = this.current; if (!r) { this.idle += m; this.autonomy(); return; } if (r.phase === 'walk') return;
    const dt = Math.min(m, r.left), k = dt / r.mins; r.left -= dt; this.g.needs.add(r.need, k); if (r.skill) this.g.chars.gain(r.skill[0], r.skill[1] * k); r.tick?.(r);
    if (r !== this.current) return;
    if (r.def?.untilNeed && this.g.s.player.needs[r.def.untilNeed as 'energy'] >= 99.5) r.left = 0;
    if (r.left <= 0.001) this.finish(true);
  }
  cancel() { if (this.current?.phase === 'do') this.finish(false); else this.next(); }
  clear() { this.queue = []; if (this.current) this.cancel(); this.current = null; }
  private finish(full: boolean) { const r = this.current!; this.current = null; r.onDone?.(full); if (r.def) this.after(r, full); if (!this.current) this.next(); }
  private next() { this.current = null; const n = this.queue.shift(); if (n) this.begin(n); this.g.bus.emit('actionEnd', undefined); }
  removeQueued(i: number) { this.queue.splice(i, 1); this.g.bus.emit('actionEnd', undefined); }

  private after(r: Running, full: boolean) {
    const g = this.g, p = g.s.player, done = 1 - r.left / r.mins, id = r.id, t = (text: string, icon: string, tone: 'good' | 'bad' | 'info' = 'good') => g.bus.emit('toast', { text, icon, tone });
    if (done < 0.5) return;
    g.stat('act:' + id); g.stat('acts');
    const tags: Dict<string[]> = { wash: ['shower', 'toilet'], eat: ['snack', 'brunch', 'barfood', 'popcorn'], night: ['dance', 'drink', 'softdrink', 'movie', 'djset', 'sing'], workout: ['run', 'runhome', 'lift', 'box', 'yoga', 'jog', 'swim', 'volley'], music: ['guitar', 'busk', 'sing', 'djset', 'music'], read: ['cookbook', 'bizbook'] };
    for (const k in tags) if (tags[k].includes(id)) g.stat('act:' + k);
    // คนรอบข้างได้พลังบวกจากกิจกรรมร่วมกัน
    if (['dance', 'volley', 'drink', 'movie', 'music'].includes(id)) for (const n of g.npcs.near().slice(0, 4)) if (g.rels.get(n.id).met) g.rels.change(n.id, 2, 0);
    const skill = (s: string) => p.skills[s] ?? 0;
    switch (r.def?.done) {
      case 'freelance': { const pay = Math.round((180 + skill('logic') * 95) * rand(0.8, 1.2) * done); g.eco.earn(pay, 'งานฟรีแลนซ์'); break; }
      case 'drink': p.drunk = clamp(p.drunk + 28); if (p.drunk > 75) t('หัวหมุนแล้ว อย่าขับรถเด็ดขาด', 'martini', 'bad'); break;
      case 'danced': if (chance(0.3 + skill('charisma') / 20)) { p.fame = clamp(p.fame + 1); t('คนทั้งฟลอร์หันมาดูท่าคุณ', 'sparkles'); } break;
      case 'perform': { const q = skill('creativity') * 8 + skill('charisma') * 3 + p.happiness * 0.2 + rand(-15, 15), crowd = g.npcs.near().length; if (q > 30) { const tip = Math.round(q * (6 + crowd * 2)); g.eco.earn(tip, 'ทิปจากคนดู'); p.fame = clamp(p.fame + 1 + q / 25); t(`โชว์ผ่าน! ทิป ฿${tip}`, 'star'); g.stat('shows'); } else { g.needs.add({ stress: 10, happy: -4 }); t('เสียงเพี้ยนไปหน่อย คนดูเริ่มคุยกันเอง', 'mic', 'bad'); } break; }
      case 'busk': { const tip = Math.round((30 + skill('creativity') * 55) * rand(0.7, 1.4) * (g.weather.wet ? 0.3 : 1)); g.eco.earn(tip, 'เปิดหมวก'); p.fame = clamp(p.fame + 0.4 + skill('creativity') * 0.1); break; }
      case 'heal': p.health = clamp(p.health + 55); t('หมอบอกว่าดีขึ้นมาก พักผ่อนเยอะ ๆ', 'stethoscope'); break;
      case 'volunteer': p.rep = clamp(p.rep + (g.has('kind') ? 5 : 3)); g.needs.add({ happy: 5 }); t('ชุมชนจดจำน้ำใจคุณ ชื่อเสียงเพิ่มขึ้น', 'hand-heart'); break;
      case 'oddjob': g.eco.earn(Math.round((90 + skill('mechanics') * 60) * done), 'ช่วยงานช่าง'); break;
      case 'recycle': { const v = irand(5, 60); g.eco.earn(v, 'ขายของเก่า'); if (chance(0.12)) { g.eco.give('novel', 1); t('เจอนิยายสภาพดีในกอง!', 'book-open'); } if (p.fame > 25 && chance(0.4)) { p.rep = clamp(p.rep - 2); t('มีคนถ่ายรูปคุณคุ้ยขยะไว้...', 'camera', 'bad'); } break; }
      case 'playkid': for (const k of g.npcs.kids()) g.rels.change(k.id, 8, 0); break;
      case 'movie': { const w = g.npcs.near().filter(n => g.rels.get(n.id).dating); for (const n of w) g.rels.change(n.id, 4, 6); break; }
    }
    if (id === 'sleep') { g.stat('slept'); g.bus.emit('toast', { text: full ? 'ตื่นเต็มอิ่ม พร้อมเริ่มวันใหม่' : 'ลุกจากเตียงทั้งที่ยังงัวเงีย', icon: 'sun', tone: 'good' }); g.save.auto(); }
  }
  /** ปล่อยให้ตัวละครดูแลตัวเองเมื่อผู้เล่นไม่สั่ง (เปิด/ปิดได้ในตั้งค่า) */
  private autonomy() {
    const g = this.g, p = g.s.player; if (!g.s.settings.autonomy || this.idle < 25 || !p.place) return; this.idle = 0;
    const want: [string, string[]][] = [['bladder', ['toilet']], ['hunger', ['snack']], ['energy', ['sleep']], ['hygiene', ['shower']], ['fun', ['tv', 'read', 'music']], ['comfort', ['sit']]];
    for (const low of want.filter(([n]) => p.needs[n as 'fun'] < 30).sort((a, b) => p.needs[a[0] as 'fun'] - p.needs[b[0] as 'fun']))
    for (const a of low[1]) { const o = g.world.objectsIn(p.place).find(o => o.def.acts.includes(a)); if (o && !this.why(a)) { this.request(a, o); return; } }
  }
}
