import { CAREERS, SKILLS, WORKEVENTS } from '../core/content';
import type { Game } from '../core/Game';
import type { WorldObj } from '../core/types';
import { chance, clamp, DAYS, pick, rand } from '../core/util';

export class CareerManager {
  constructor(private g: Game) { g.bus.on('hour', () => this.attendance()); }
  private get p() { return this.g.s.player; }
  def() { return this.p.job ? CAREERS[this.p.job.id] : null; }
  level() { return this.p.job ? CAREERS[this.p.job.id].levels[this.p.job.level] : null; }
  missing(id: string, lv: number): string[] { const l = CAREERS[id].levels[lv]; const o = Object.entries(l.req).filter(([k, v]) => this.g.chars.level(k) < v).map(([k, v]) => `${SKILLS[k][0]} ${v}`); if (l.fame && this.p.fame < l.fame) o.push(`ความดัง ${l.fame}`); return o; }
  scheduleText(id: string, lv: number) { const c = CAREERS[id], l = c.levels[lv]; return `${c.days.map(d => DAYS[d].slice(0, 2)).join(' ')} · ${l.start}:00–${l.end}:00`; }
  /** ตำแหน่งเริ่มต้นที่ได้เมื่อสมัคร ขึ้นกับทักษะ */
  entryLevel(id: string) { let l = 0; while (l < 1 && !this.missing(id, l + 1).length) l++; return l; }
  apply(id: string, lv = this.entryLevel(id)) {
    const c = CAREERS[id]; if (this.p.job?.id === id) return false;
    if (this.p.rep < 8 && chance(0.6)) { this.g.bus.emit('toast', { text: `${c.name} ปฏิเสธใบสมัคร เพราะชื่อเสียงของคุณ`, icon: 'file-user', tone: 'bad' }); return false; }
    this.p.job = { id, level: lv, perf: 50, missed: 0, since: this.g.time.day, lastDay: this.g.time.day - (this.lateToday(id, lv) ? 0 : 1) };
    this.g.stat('jobs'); this.g.bus.emit('toast', { text: `ได้งานแล้ว: ${c.levels[lv].title} (${this.scheduleText(id, lv)})`, icon: c.icon, tone: 'good' }); this.g.bus.emit('sfx', 'level'); this.g.missions.check(); return true;
  }
  private lateToday(id: string, lv: number) { return this.g.time.hour > CAREERS[id].levels[lv].start; }
  quit() { if (!this.p.job) return; this.g.bus.emit('toast', { text: 'ลาออกแล้ว อิสระ แต่ไม่มีเงินเดือน', icon: 'door-open' }); this.p.job = null; }
  workday(day = this.g.time.day) { const c = this.def(); return !!c && c.days.includes((day + 1) % 7); }
  canWork(): string | null {
    const c = this.def(), l = this.level(), j = this.p.job; if (!c || !l || !j) return 'คุณไม่ได้ทำงานที่นี่ ลองสมัครก่อน'; if (this.p.place && this.p.place !== c.place) return `ที่ทำงานของคุณคือ ${this.g.world.byId.get(c.place)!.name}`;
    if (!this.workday()) return 'วันนี้เป็นวันหยุดของคุณ'; if (j.lastDay >= this.g.time.day) return 'วันนี้เข้ากะไปแล้ว'; const h = this.g.time.hour;
    if (h < l.start - 1) return `กะเริ่ม ${l.start}:00 มาเร็วไปหน่อย`; if (h >= l.end - 1) return 'กะวันนี้จบไปแล้ว'; if (this.p.drunk > 40) return 'หัวหน้าไม่ให้เข้างานทั้งที่เมา'; return null;
  }
  askShift(obj?: WorldObj) {
    const c = this.def()!, l = this.level()!, go = (id: string, k: { perf: number; stress: number; fun?: number; social?: number; sk: number }, label: string) => ({ label, fn: () => this.shift(id, k, obj) });
    this.g.bus.emit('dialog', { title: `${l.title} · ${c.name}`, text: `${c.tasks} กะนี้เลิก ${l.end}:00 น. ค่าแรง ฿${l.pay.toLocaleString()} จะทำงานแบบไหนดี`, icon: c.icon, choices: [
      go('normal', { perf: 9, stress: 20, sk: 1 }, 'ทำงานตามปกติ'), go('hard', { perf: 18, stress: 40, fun: -14, sk: 1.5 }, 'ทุ่มสุดตัว (ผลงานพุ่ง เครียดหนัก)'), go('social', { perf: 5, stress: 10, social: 34, fun: 8, sk: 0.7 }, 'ผูกมิตรกับเพื่อนร่วมงาน'), go('slack', { perf: -8, stress: -6, fun: 14, sk: 0.2 }, 'อู้เนียน ๆ')] });
  }
  private shift(mode: string, k: { perf: number; stress: number; fun?: number; social?: number; sk: number }, obj?: WorldObj) {
    const g = this.g, c = this.def()!, l = this.level()!, j = this.p.job!, late = Math.max(0, g.time.hour - l.start - 0.1), mins = Math.max(30, (l.end - g.time.hour) * 60), full = (l.end - l.start) * 60, evAt = rand(0.3, 0.7), before = mins; let fired = false;
    j.lastDay = g.time.day; const f = mins / full;
    g.actions.run({ id: 'work', label: l.title, icon: c.icon, anim: c.anim, mins, ff: 24, obj, need: { stress: k.stress * f, fun: (k.fun ?? -6) * f, social: (k.social ?? 10) * f, comfort: -10 * f, bladder: 30 * f, hunger: 14 * f, energy: -6 * f }, skill: [c.skill, 90 * k.sk * f],
      tick: r => { if (!fired && r.left < before * (1 - evAt)) { fired = true; if (chance(0.75)) this.chanceEvent(); } },
      onDone: () => { const a = g.actions, left = a.current?.left ?? 0; void left; const worked = clamp((g.s.time - start) / full, 0, 1), pay = Math.round(l.pay * worked * (this.p.job ? 1 : 0.5)); g.eco.earn(pay, 'ค่าแรง ' + l.title); g.stat('shifts');
        if (!this.p.job) return; let d = k.perf * worked + (g.needs.mood - 55) * 0.16 + g.chars.level(c.skill) * 0.8 - late * 7; if (g.has('ambitious')) d += 4; if (worked < 0.6) d -= 12; j.perf = clamp(j.perf + d, 0, 100);
        if (mode === 'social') for (const n of g.s.npcs.filter(n => n.job?.place === c.place).slice(0, 4)) g.rels.meet(n.id, 6);
        g.bus.emit('toast', { text: `เลิกงาน ได้ ฿${pay.toLocaleString()} · ผลงาน ${Math.round(j.perf)}%${late > 0.3 ? ' (มาสาย)' : ''}`, icon: c.icon, tone: 'good' }); this.review(); } });
    const start = g.s.time;
  }
  private chanceEvent() { const e = pick(WORKEVENTS), g = this.g; g.bus.emit('dialog', { title: 'ระหว่างทำงาน', text: e.text, icon: 'briefcase-business', choices: e.choices.map(c => ({ label: c.label, hint: c.skill ? 'ใช้' + SKILLS[c.skill][0] : undefined, fn: () => g.resolve(c, {}) })) }); }
  review(asked = false) {
    const j = this.p.job!, c = this.def()!, g = this.g;
    if (j.perf >= (asked ? 80 : 96) && j.level < c.levels.length - 1) {
      const miss = this.missing(j.id, j.level + 1);
      if (miss.length) { if (asked || chance(0.5)) g.bus.emit('toast', { text: `ยังเลื่อนขั้นไม่ได้ ต้องมี: ${miss.join(', ')}`, icon: 'badge-dollar-sign' }); return; }
      j.level++; j.perf = 45; g.stat('promos'); const l = c.levels[j.level]; g.eco.earn(l.pay, 'โบนัสเลื่อนตำแหน่ง'); g.needs.add({ happy: 14, stress: -10 }); if (j.id === 'entertain') this.p.fame = clamp(this.p.fame + 8);
      g.bus.emit('dialog', { title: 'เลื่อนตำแหน่ง!', text: `ตอนนี้คุณคือ “${l.title}” ค่าแรงกะละ ฿${l.pay.toLocaleString()} เวลาใหม่ ${this.scheduleText(j.id, j.level)}`, icon: 'badge-check', choices: [{ label: 'เยี่ยมไปเลย', fn: () => {} }] }); g.bus.emit('sfx', 'win'); g.news(`${this.p.name} ได้เลื่อนเป็น${l.title}`); g.missions.check();
    } else if (asked) { g.bus.emit('toast', { text: `หัวหน้าบอกว่าผลงาน ${Math.round(j.perf)}% ยังไม่ถึงเกณฑ์ 80%`, icon: 'badge-dollar-sign', tone: 'bad' }); }
    else if (j.perf <= 3) { if (j.level > 0) { j.level--; j.perf = 40; g.bus.emit('toast', { text: 'ถูกลดตำแหน่ง', icon: 'trending-down', tone: 'bad' }); } else this.fire('ผลงานแย่ต่อเนื่อง'); }
  }
  askRaise() { this.review(true); }
  fire(why: string) { if (!this.p.job) return; this.p.job = null; this.g.needs.add({ happy: -15, stress: 20 }); this.g.bus.emit('dialog', { title: 'ถูกเลิกจ้าง', text: `${why} บริษัทขอยุติการจ้างงานตั้งแต่วันนี้`, icon: 'door-open', choices: [{ label: 'เก็บของออกจากโต๊ะ', fn: () => {} }] }); }
  private attendance() {
    const j = this.p.job, l = this.level(); if (!j || !l || !this.workday()) return; const h = Math.floor(this.g.time.hour), d = this.g.time.day;
    if (j.lastDay < d && h === l.start - 1) this.g.bus.emit('toast', { text: `อีกหนึ่งชั่วโมงต้องเข้างานที่ ${this.g.world.byId.get(CAREERS[j.id].place)!.name}`, icon: 'alarm-clock' });
    if (j.lastDay < d && h >= l.end - 1) { j.lastDay = d; j.missed++; j.perf = clamp(j.perf - 22); if (j.missed >= 3) this.fire('ขาดงานครบสามครั้ง'); else { this.g.msg('ฝ่ายบุคคล', `วันนี้คุณขาดงาน (${j.missed}/3) ถ้าครบสามครั้งจะถูกเลิกจ้าง`); this.g.bus.emit('toast', { text: `ขาดงาน! (${j.missed}/3)`, icon: 'alarm-clock-off', tone: 'bad' }); } }
  }
}
