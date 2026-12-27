import { NEEDS } from '../core/content';
import type { Game } from '../core/Game';
import type { NeedId } from '../core/types';
import { clamp } from '../core/util';
/** อัตราลดต่อชั่วโมงเกมขณะตื่น */
const DECAY: Record<NeedId, number> = { hunger: 5.6, energy: 5.2, hygiene: 3.6, bladder: 8, social: 3.6, fun: 4.4, comfort: 4, stress: 0 };
const WARN: Record<string, string> = { hunger: 'ท้องร้องแล้ว หาอะไรกินหน่อย', energy: 'ตาจะปิดแล้ว ควรนอนพัก', hygiene: 'เริ่มมีกลิ่นตัว อาบน้ำเถอะ', bladder: 'ปวดห้องน้ำมาก!', social: 'เหงาจัง อยากคุยกับใครสักคน', fun: 'เบื่อสุด ๆ หาอะไรสนุกทำดีกว่า', comfort: 'ปวดเมื่อยไปทั้งตัว ได้นั่งพักคงดี' };
export interface Moodlet { text: string; tone: 'good' | 'bad'; icon: string }

export class NeedsManager {
  private warned = new Set<string>();
  constructor(private g: Game) { g.bus.on('load', () => this.warned.clear()); }
  /** 0–100 โดยความเครียดถูกกลับด้าน */
  level(n: NeedId) { const v = this.g.s.player.needs[n]; return n === 'stress' ? 100 - v : v; }
  add(d: Record<string, number>, k = 1) {
    const p = this.g.s.player;
    for (const n in d) {
      if (n === 'health') p.health = clamp(p.health + d[n] * k); else if (n === 'happy') p.happiness = clamp(p.happiness + d[n] * k);
      else if (n in p.needs) { let v = d[n] * k; if (n === 'stress' && v > 0) v *= this.g.has('chill') ? 0.7 : this.g.has('ambitious') ? 1.25 : 1; p.needs[n as NeedId] = clamp(p.needs[n as NeedId] + v); }
    }
  }
  get mood() { const n = this.g.s.player.needs, w = { hunger: 1.4, energy: 1.4, hygiene: 0.9, bladder: 1, social: 0.9, fun: 1, comfort: 0.6, stress: 1.3 }; let s = 0, t = 0; for (const k in w) { const q = w[k as NeedId]; s += this.level(k as NeedId) * q; t += q; } void n; return s / t; }
  get moodWord() { const m = this.g.s.player.happiness; return m > 82 ? 'มีความสุขมาก' : m > 64 ? 'อารมณ์ดี' : m > 46 ? 'เรื่อย ๆ' : m > 28 ? 'หม่นหมอง' : 'แย่มาก'; }
  moodlets(): Moodlet[] {
    const p = this.g.s.player, n = p.needs, o: Moodlet[] = [], b = (c: boolean, text: string, icon: string, tone: 'good' | 'bad') => { if (c) o.push({ text, icon, tone }); };
    b(n.hunger < 25, 'หิวโซ', 'utensils', 'bad'); b(n.hunger > 88, 'อิ่มแปล้', 'utensils', 'good'); b(n.energy < 22, 'ง่วงจัด', 'moon', 'bad'); b(n.energy > 88, 'สดชื่น', 'zap', 'good');
    b(n.hygiene < 25, 'ตัวเหม็น', 'shower-head', 'bad'); b(n.hygiene > 92, 'หอมสะอาด', 'sparkles', 'good'); b(n.stress > 70, 'เครียดหนัก', 'brain', 'bad'); b(n.stress < 12, 'ผ่อนคลาย', 'flower-2', 'good');
    b(n.social < 22, 'เหงา', 'message-circle', 'bad'); b(n.fun < 20, 'เบื่อ', 'meh', 'bad'); b(n.fun > 85, 'สนุกสุด ๆ', 'party-popper', 'good'); b(p.drunk > 15, 'มึนเมา', 'martini', 'bad'); b(p.health < 45, 'ป่วย', 'thermometer', 'bad');
    const inLove = Object.values(this.g.s.rels).some(r => r.dating && r.r > 55); b(inLove, 'กำลังมีความรัก', 'heart', 'good'); b(this.g.s.bills.overdue > 0, 'มีบิลค้าง', 'receipt-text', 'bad');
    return o;
  }
  tick(m: number) {
    const p = this.g.s.player, h = m / 60, a = this.g.actions.current, asleep = a?.phase === 'do' && a.anim === 'sleep' && a.id === 'sleep';
    const T = (t: string) => this.g.has(t);
    for (const k in DECAY) {
      const n = k as NeedId; let d = DECAY[n] * h; if (!d) continue;
      if (asleep) d *= n === 'energy' ? 0 : n === 'bladder' ? 0.55 : n === 'hunger' ? 0.4 : 0.25;
      if (n === 'social') d *= T('shy') ? 0.6 : T('outgoing') ? 1.25 : 1;
      if (n === 'energy') { d *= T('active') ? 0.85 : 1; if (T('nightowl')) d *= this.g.time.night ? 0.6 : 1.2; }
      if (n === 'hygiene' && T('neat')) d *= 0.7;
      p.needs[n] = clamp(p.needs[n] - d);
      if (n !== 'stress' && p.needs[n] < 18 && !this.warned.has(n) && !asleep) { this.warned.add(n); this.g.bus.emit('toast', { text: WARN[n], icon: NEEDS[n][1], tone: 'bad' }); this.g.bus.emit('sfx', 'warn'); }
      if (p.needs[n] > 35) this.warned.delete(n);
    }
    // ความเครียดเกิดจากความต้องการที่ถูกละเลย และคลายเองช้า ๆ
    const neglected = (['hunger', 'energy', 'bladder', 'hygiene', 'social'] as NeedId[]).filter(n => p.needs[n] < 25).length;
    this.add({ stress: (neglected * 3 - 1.4 + (this.g.s.bills.overdue ? 1.5 : 0)) * h });
    p.drunk = clamp(p.drunk - 14 * h);
    const target = this.mood * 0.75 + this.social() * 0.25; p.happiness = clamp(p.happiness + (target - p.happiness) * (1 - Math.exp(-h / 3)));
    let dh = p.needs.hunger > 45 && p.needs.energy > 35 ? 1.4 : 0.2; if (p.needs.hunger < 4) dh -= 4; if (p.needs.energy < 4) dh -= 2.5; if (p.needs.stress > 88) dh -= 0.8; p.health = clamp(p.health + dh * h);
    if (p.needs.bladder <= 0) { p.needs.bladder = 70; p.needs.hygiene = Math.min(p.needs.hygiene, 12); this.add({ stress: 18, happy: -12 }); this.g.bus.emit('toast', { text: 'กลั้นไม่ไหวแล้ว... น่าอายที่สุด', icon: 'droplets', tone: 'bad' });
      for (const n of this.g.npcs.near()) this.g.rels.change(n.id, -4, 0); }
    if (p.needs.energy <= 0 && !asleep) this.collapse('หมดแรงจนหลับกลางอากาศ');
    if (p.health <= 1) this.collapse('ร่างกายไม่ไหวแล้ว');
  }
  /** คุณภาพชีวิตทางสังคมจากความสัมพันธ์ */
  private social() { let v = 40; for (const r of Object.values(this.g.s.rels)) { if (r.f > 40) v += 5; if (r.dating) v += 14; if (r.f < -40) v -= 5; } return clamp(v); }
  private collapse(why: string) {
    const g = this.g, p = g.s.player; g.actions.clear(); g.vehicles.forceExit(); const fee = Math.min(Math.max(p.money, 0), 900);
    g.time.advance(360); p.needs.energy = 62; p.needs.hunger = Math.max(p.needs.hunger, 45); p.needs.bladder = 60; p.health = Math.max(p.health, 45); p.needs.stress = clamp(p.needs.stress + 10);
    if (fee) g.eco.spend(fee, 'ค่ารักษาฉุกเฉิน', true); g.enterPlace('hospital', true); g.bus.emit('collapse', why);
    g.bus.emit('dialog', { title: 'ตื่นที่โรงพยาบาล', text: `${why} มีคนพาคุณมาส่งโรงพยาบาล หลับไปหกชั่วโมง เสียค่ารักษา ฿${fee}`, icon: 'hospital', choices: [{ label: 'ค่อย ๆ ลุกขึ้น', fn: () => {} }] });
  }
}
