/** คิวการกระทำ: เดินไปหาวัตถุ → ทำกิจกรรม → ผลลัพธ์ (แนวคิดคิวแบบเกมจำลองชีวิตบนมือถือยุคแรก) */
import { ACTS, ITEMS } from '../core/content';
import type { Game } from '../core/Game';
import type { ActivityDef, Dict, WorldObj } from '../core/types';
import { chance, clamp, irand, pick, rand, short } from '../core/util';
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
    if (id === 'busk' && !p.inv.guitar_item) return 'ต้องมีกีตาร์พกพา (ซื้อที่ห้าง)';
    if (id === 'fish' && !p.inv.rod && !p.inv.rod_pro) return 'ต้องมีคันเบ็ด (ซื้อที่ห้าง)';
    if (id === 'cook' && !this.g.eco.cookable().length) return 'วัตถุดิบไม่พอ';
    if (id === 'eatmeal' && !this.g.eco.edible().length) return 'ไม่มีอาหารในกระเป๋า';
    if (id === 'work') { const r = this.g.career.canWork(); if (r) return r; }
    if (id === 'robstore') { if (this.g.s.weapon === 'fist') return 'ต้องถืออาวุธก่อน'; if (this.g.s.taken.includes('rob:' + p.place)) return 'วันนี้ร้านนี้ไม่มีเงินเหลือแล้ว'; }
    if ((id === 'cracksafe' || id === 'burgle_s') && !p.inv.crowbar) return 'ต้องมีชะแลง (ร้านฮาร์ดแวร์)';
    if (id === 'heal' && p.hp > 98 && p.health > 90) return 'แข็งแรงดีอยู่แล้ว';
    if ((id === 'payfine' || id === 'turnin') && !this.g.s.wanted) return 'คุณไม่มีคดีติดตัว';
    if (id === 'sleep' && p.needs.energy > 90) return 'ยังไม่ง่วงเลย';
    if (id === 'playkid' && !this.g.npcs.kids().length) return 'ยังไม่มีลูกในบ้าน';
    if (id === 'askraise' && !p.job) return 'ยังไม่มีงานประจำ';
    return null;
  }
  /** ของที่ใช้ได้ทีละคนและมีคนใช้อยู่ */
  taken(o?: WorldObj) { return !!o && !o.outdoor && this.g.occupied.has(o.uid); }
  /** ถ้ามีคนนั่งอยู่ หาตัวว่างชนิดเดียวกันที่ใกล้ที่สุด */
  private vacant(o: WorldObj): WorldObj | null { if (!this.taken(o)) return o; const pl = this.g.s.player.place; if (!pl) return null; return this.g.world.objectsIn(pl).filter(q => q.def.model === o.def.model && !this.taken(q)).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0] ?? null; }
  private redirect(obj?: WorldObj): WorldObj | undefined | false { if (!obj || !this.taken(obj)) return obj; const who = this.g.npcs.get(this.g.occupied.get(obj.uid)!)?.name ?? this.g.crowd.indoor.find(n => n.id === this.g.occupied.get(obj.uid))?.name, v = this.vacant(obj); this.g.bus.emit('toast', { text: v ? `${who ? short(who) + 'ใช้อยู่' : 'มีคนใช้อยู่'} ไปใช้ตัวที่ว่างแทน` : `${who ? short(who) : 'มีคน'}ใช้อยู่ รอให้ว่างก่อน`, icon: 'armchair', tone: v ? 'info' : 'bad' }); return v ?? false; }
  request(id: string, obj?: WorldObj) {
    const sp = this.redirect(obj); if (sp === false) return false; obj = sp;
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
const pl = this.g.s.player.place, seats = pl ? this.g.world.objectsIn(pl).filter(s => ['chair', 'stool', 'sofa'].includes(s.def.model) && !this.taken(s)) : [];
    const seat = seats[Math.floor(Math.random() * Math.min(3, seats.length))]; if (!seat) return this.run(o); const r: Running = { ...o, left: o.mins, need: o.need ?? {}, ff: o.ff ?? 1, phase: 'walk', obj: seat }; this.idle = 0; this.current = r; if (this.autoArrive) this.arrive(); this.g.bus.emit('actionStart', undefined);
  }
  private begin(r: Running) { this.current = r; this.idle = 0; if (!r.obj || this.autoArrive) this.arrive(); }
  arrive() {
    const r = this.current; if (!r || r.phase === 'do') return; const d = r.def;
    if (this.taken(r.obj)) { const v = this.redirect(r.obj); if (!v) return this.next(); r.obj = v; if (!this.autoArrive) { this.g.bus.emit('actionStart', undefined); return; } }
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
    else if (k === 'refuel') this.g.vehicles.refuel(); else if (k === 'bills') this.g.eco.payBills(); else if (k === 'turnin') this.g.combat.busted(); else if (k === 'payfine') { if (this.g.eco.spend(this.g.combat.clearCost(), 'ค่าปรับ')) { this.g.combat.setWanted(0); this.g.bus.emit('toast', { text: 'เคลียร์คดีแล้ว', icon: 'badge-check', tone: 'good' }); } } else this.g.bus.emit('open', { what: k, arg });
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
    const tags: Dict<string[]> = { wash: ['shower', 'toilet', 'wash'], merit: ['sangkhathan'], calm: ['pray', 'meditate', 'merit', 'sangkhathan'], eat: ['snack', 'brunch', 'barfood', 'popcorn'], night: ['dance', 'drink', 'buy_beer', 'softdrink', 'movie', 'djset', 'sing'], workout: ['run', 'runhome', 'lift', 'box', 'yoga', 'jog', 'box_home'], music: ['guitar', 'busk', 'sing', 'djset', 'music'], read: ['cookbook', 'bizbook'] };
    for (const k in tags) if (tags[k].includes(id)) g.stat('act:' + k);
    // คนรอบข้างได้พลังบวกจากกิจกรรมร่วมกัน
    if (['dance', 'drink', 'movie', 'music'].includes(id)) for (const n of g.npcs.near().slice(0, 4)) if (g.rels.get(n.id).met) g.rels.change(n.id, 2, 0);
    const skill = (s: string) => p.skills[s] ?? 0;
    switch (r.def?.done) {
      case 'freelance': { const pay = Math.round((180 + skill('logic') * 95) * rand(0.8, 1.2) * done); g.eco.earn(pay, 'งานฟรีแลนซ์'); break; }
      case 'drink': p.drunk = clamp(p.drunk + 28); if (p.drunk > 75) t('หัวหมุนแล้ว อย่าขับรถเด็ดขาด', 'martini', 'bad'); break;
      case 'danced': if (chance(0.3 + skill('charisma') / 20)) { p.fame = clamp(p.fame + 1); t('คนทั้งฟลอร์หันมาดูท่าคุณ', 'sparkles'); } break;
      case 'perform': { const q = skill('creativity') * 8 + skill('charisma') * 3 + p.happiness * 0.2 + rand(-15, 15), crowd = g.npcs.near().length; if (q > 30) { const tip = Math.round(q * (6 + crowd * 2)); g.eco.earn(tip, 'ทิปจากคนดู'); p.fame = clamp(p.fame + 1 + q / 25); t(`โชว์ผ่าน! ทิป ฿${tip}`, 'star'); g.stat('shows'); } else { g.needs.add({ stress: 10, happy: -4 }); t('เสียงเพี้ยนไปหน่อย คนดูเริ่มคุยกันเอง', 'mic', 'bad'); } break; }
      case 'busk': { const tip = Math.round((30 + skill('creativity') * 55) * rand(0.7, 1.4) * (g.weather.wet ? 0.3 : 1)); g.eco.earn(tip, 'เปิดหมวก'); p.fame = clamp(p.fame + 0.4 + skill('creativity') * 0.1); break; }
      case 'heal': p.health = clamp(p.health + 55); p.hp = 100; t('หมอบอกว่าดีขึ้นมาก พักผ่อนเยอะ ๆ', 'stethoscope'); break;
      case 'pray': p.happiness = clamp(p.happiness + 4); break;
      case 'merit': p.rep = clamp(p.rep + 2); p.happiness = clamp(p.happiness + 6); if (g.s.wanted === 1) { g.combat.setWanted(0); } t('อิ่มบุญ ใจเบาขึ้นเยอะ', 'hand-heart'); break;
      case 'fortune': { const f = pick([['ใบที่ 9: โชคลาภวิ่งเข้าหา', 1], ['ใบที่ 3: คนไกลกำลังคิดถึง', 0], ['ใบที่ 17: ระวังทางถนน', 0], ['ใบที่ 28: ความรักเบ่งบาน', 0], ['ใบที่ 1: ทำสิ่งใดสำเร็จทุกประการ', 1]] as [string, number][]); if (f[1]) g.eco.earn(irand(50, 400), 'ถูกเลขท้าย'); t(f[0], 'scroll-text', 'info'); break; }
      case 'massage': p.hp = Math.min(100, p.hp + 20); break;
      case 'report': p.rep = clamp(p.rep + 1); g.eco.earn(150, 'รางวัลนำจับ'); break;
      case 'range': g.stat('range'); t('เข้าเป้าเกือบหมด', 'crosshair'); break;
      case 'burgle': case 'cracksafe': { const key = `${r.id}:${p.place}:${r.obj?.uid}`; if (g.s.taken.includes(key)) { t('ไม่มีอะไรเหลือแล้ว', 'search', 'info'); break; } g.s.taken.push(key); const safe = r.def.done === 'cracksafe', v = safe ? irand(900, 4200) : irand(60, 520); g.eco.earn(v, 'ของที่หยิบมา'); p.rep = clamp(p.rep - (safe ? 3 : 1)); g.stat('burgled'); if (chance((safe ? 0.6 : 0.3) - skill('mechanics') * 0.03)) { g.combat.addHeat(safe ? 38 : 14, 'บุกรุกและลักทรัพย์'); t('มีคนเห็น! โทรแจ้งตำรวจแล้ว', 'siren', 'bad'); } else t(`ได้มา ฿${v.toLocaleString()} แบบเงียบ ๆ`, 'search'); break; }
      case 'rob': { g.s.taken.push('rob:' + p.place); const big = ['jewel', 'bank'].includes(g.world.byId.get(p.place!)!.type), v = big ? irand(9000, 24000) : irand(900, 3600); g.eco.earn(v, 'เงินปล้น'); p.rep = clamp(p.rep - 6); g.stat('robbed'); g.combat.addHeat(big ? 125 : 45, big ? 'ปล้นร้านทอง' : 'ปล้นร้าน'); t(`คว้าเงินมา ฿${v.toLocaleString()} หนีเร็ว!`, 'siren', 'bad'); break; }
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
    for (const a of low[1]) { const o = g.world.objectsIn(p.place).find(o => o.def.acts.includes(a) && !this.taken(o)); if (o && !this.why(a)) { this.request(a, o); return; } }
  }
}
