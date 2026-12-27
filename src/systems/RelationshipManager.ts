import { ITEMS, LIKES, LINES, SOCIALS, TRAITS } from '../core/content';
import type { Game } from '../core/Game';
import type { Npc, Rel } from '../core/types';
import { chance, clamp, fmt, pick, short } from '../core/util';
export interface Status { id: string; name: string; tone: 'good' | 'bad' | 'love' | 'none' }
export interface SocialResult { ok: boolean; line: string; df: number; dr: number; end?: boolean }

export class RelationshipManager {
  constructor(private g: Game) { g.bus.on('day', () => this.fade()); }
  get(id: string): Rel { const r = this.g.s.rels; return (r[id] ??= { f: 0, r: 0, met: false, known: [], mem: [], bore: {}, last: 0, anger: 0 }); }
  status(id: string): Status {
    const r = this.get(id), S = (id: string, name: string, tone: Status['tone']): Status => ({ id, name, tone });
    if (r.family) return S('family', 'ครอบครัว', 'love'); if (r.married) return S('partner', 'คู่ชีวิต', 'love'); if (r.f <= -40) return S('enemy', 'ศัตรู', 'bad');
    if (r.dating) return r.r >= 75 ? S('partner', 'คนรัก', 'love') : S('dating', 'กำลังคบกัน', 'love'); if (r.r >= 25) return S('romance', 'มีใจให้กัน', 'love');
    if (r.f >= 70) return S('close', 'เพื่อนสนิท', 'good'); if (r.f >= 35) return S('friend', 'เพื่อน', 'good'); if (r.f <= -15) return S('dislike', 'ไม่ถูกกัน', 'bad'); return r.met ? S('acq', 'คนรู้จัก', 'none') : S('stranger', 'คนแปลกหน้า', 'none');
  }
  meet(id: string, f = 4) { const r = this.get(id); if (!r.met) { r.met = true; this.g.stat('met'); this.g.missions.check(); } this.change(id, f, 0); }
  change(id: string, f: number, r = 0, mem?: string) {
    const rel = this.get(id), was = this.status(id).id, n = this.g.npcs.get(id); if (f > 0) f *= this.g.has('outgoing') ? 1.2 : 1; if (r > 0 && this.g.has('romantic')) r *= 1.25; if (n?.kid) r = 0;
    rel.f = clamp(rel.f + f, -100, 100); rel.r = clamp(rel.r + r); if (mem) this.remember(id, mem, f + r); if (f < -8) rel.anger = clamp(rel.anger - f * 1.6); rel.last = this.g.s.time;
    const now = this.status(id); if (now.id !== was && rel.met) { this.g.bus.emit('toast', { text: `${short(this.g.npcs.name(id))}: ${now.name}`, icon: now.tone === 'love' ? 'heart' : now.tone === 'bad' ? 'swords' : 'users', tone: now.tone === 'bad' ? 'bad' : 'good' }); this.g.missions.check(); }
    this.g.bus.emit('rel', id);
  }
  remember(id: string, k: string, w: number) { const m = this.get(id).mem; m.unshift({ d: this.g.time.day, k, w: Math.round(w) }); m.length = Math.min(m.length, 12); }
  /** อดีตถ่วงอนาคต: ความทรงจำจางลงตามวัน แต่ไม่หายทันที */
  memoryBias(id: string) { const d = this.g.time.day; return clamp(this.get(id).mem.reduce((a, m) => a + m.w * Math.pow(0.88, d - m.d), 0) / 160, -0.35, 0.3); }
  compat(n: Npc) { const p = this.g.s.player; let c = 0; for (const t of n.traits) { if (p.traits.includes(t)) c += 0.05; const o = TRAITS[t].opp; if (o && p.traits.includes(o)) c -= 0.07; } return c; }
  odds(id: string, sid: string) {
    const s = SOCIALS[sid], r = this.get(id), n = this.g.npcs.get(id)!, p = this.g.s.player;
    let c = 0.62 + (s.base ?? 0) + r.f / 260 + this.g.chars.level('charisma') * 0.03 + this.memoryBias(id) + this.compat(n) + (n.mood - 50) / 260 + (p.rep - 40) / 500 - r.anger / 130 - (r.bore[sid] ?? 0) * 0.16;
    for (const t in s.trait ?? {}) if (p.traits.includes(t)) c += s.trait![t]; for (const t in s.like ?? {}) if (n.traits.includes(t)) c += s.like![t];
    if (s.cat === 'romance') { c += r.r / 220 - 0.08; if (p.traits.includes('shy')) c -= 0.1; if (r.married || r.dating) c += 0.2; if (p.look.top === 'dress' || p.look.top === 'jacket') c += 0.03; }
    if (p.needs.hygiene < 25) c -= 0.22; if (p.drunk > 60) c -= 0.1; return clamp(c, 0.04, 0.97);
  }
  available(id: string) {
    const r = this.get(id), n = this.g.npcs.get(id)!;
    return Object.keys(SOCIALS).filter(k => { const s = SOCIALS[k]; if (s.once === 'unmet') return !r.met; if (s.met && !r.met) return false; if (n.kid && (s.cat !== 'friendly' || ['secret', 'hangout', 'favor'].includes(k))) return false; if (r.family && s.cat === 'romance') return false;
      if (s.minF !== undefined && r.f < s.minF) return false; if (s.maxF !== undefined && r.f > s.maxF && r.anger < 10) return false; if (s.minR !== undefined && r.r < s.minR) return false;
      if (k === 'goout') return !r.dating && !r.married; if (k === 'propose') return !!r.dating && !r.married; if (k === 'movein') return !!(r.dating || r.married) && n.home !== this.g.s.player.home; if (k === 'breakup') return !!(r.dating || r.married); return true; });
  }
  do(id: string, sid: string, arg?: string): SocialResult {
    const g = this.g, s = SOCIALS[sid], n = g.npcs.get(id)!, r = this.get(id); g.time.advance(4); g.stat('talks'); g.needs.add({ social: 9, fun: 2, stress: s.cat === 'mean' ? 4 : -1.5 });
    if (n.kid && s.cat === 'romance') return { ok: false, line: '...', df: 0, dr: 0 };
    n.needs.social = clamp(n.needs.social + 10); n.act.until = Math.max(n.act.until, g.s.time + 14);
    if (r.anger > 45 && s.cat !== 'mean' && s.special !== 'apologize') { return { ok: false, line: pick(LINES.angry), df: 0, dr: 0, end: true }; }
    if (sid === 'topic') return this.topic(n, r, arg!); if (sid === 'gift') return this.gift(n, r, arg!);
    const ok = chance(this.odds(id, sid)); r.bore[sid] = (r.bore[sid] ?? 0) + 1; let df = 0, dr = 0, line = '';
    if (s.cat === 'mean') { df = s.f * (ok ? 1 : 0.7); dr = -Math.abs(s.f) * 0.5; line = pick(LINES.mean[ok ? 'ok' : 'no']); this.remember(id, sid === 'tease' ? 'ถูกแซวแรง' : sid === 'insult' ? 'ถูกด่า' : 'ทะเลาะกัน', df); if (sid !== 'tease') { g.s.player.rep = clamp(g.s.player.rep - 1); g.stat('insults'); } if (g.has('hothead')) g.needs.add({ stress: -12 }); }
    else if (s.special === 'apologize') { df = ok ? 12 : 1; if (ok) { r.anger = 0; line = 'อืม... ขอบคุณที่มาพูดตรง ๆ ลืมมันไปเถอะ'; this.remember(id, 'ขอโทษอย่างจริงใจ', 12); } else { r.anger = clamp(r.anger - 12); line = 'ขอเวลาหน่อยนะ ยังไม่พร้อม'; } }
    else if (s.special === 'breakup') { r.dating = r.married = false; df = -28; dr = -65; line = 'ถ้านั่นคือสิ่งที่เธอต้องการ... ก็ได้'; this.remember(id, 'บอกเลิก', -40); g.needs.add({ stress: 18, happy: -14 }); if (n.home === g.s.player.home) g.npcs.rehome(n); g.news(`${g.s.player.name} เลิกกับ ${n.name}`); }
    else if (s.special === 'goout') { const yes = chance(this.odds(id, sid) + 0.15); if (yes) { const others = Object.keys(g.s.rels).filter(k => k !== id && g.s.rels[k].dating); r.dating = true; df = 8; dr = 16; line = 'รอฟังคำนี้มานานแล้วนะ... ตกลง!'; this.remember(id, 'เริ่มคบกัน', 25); for (const o of others) { this.change(o, -45, -40, 'จับได้ว่านอกใจ'); this.get(o).dating = false; g.msg(g.npcs.name(o), 'รู้เรื่องหมดแล้ว อย่าติดต่อมาอีก'); } g.news(`${g.s.player.name} กับ ${n.name} เปิดตัวว่าคบกัน`); g.stat('couples'); } else { df = -2; dr = -8; line = 'ขอเวลาคิดก่อนนะ เรายังไม่แน่ใจ'; } g.missions.check(); }
    else if (s.special === 'propose') { if (!g.s.player.inv.ring) return { ok: false, line: '(คุณต้องมีแหวนหมั้นก่อน ซื้อได้ที่ร้านของขวัญ)', df: 0, dr: 0 }; if (ok) { g.eco.take('ring'); r.married = true; r.dating = true; df = 20; dr = 20; line = 'ตกลง! ตกลง ตกลง ตกลง!'; this.remember(id, 'วันที่ขอแต่งงาน', 50); g.stat('weddings'); g.needs.add({ happy: 30, stress: -20 }); g.news(`${g.s.player.name} แต่งงานกับ ${n.name} แล้ว!`); n.home = g.s.player.home; g.bus.emit('sfx', 'win'); g.bus.emit('dialog', { title: 'แต่งงานแล้ว!', text: `คุณกับ${n.name}จดทะเบียนกันเรียบร้อย ทั้งเมืองส่งคำอวยพร และเขาจะย้ายมาอยู่บ้านเดียวกับคุณ`, icon: 'gem', npc: id, choices: [{ label: 'เริ่มชีวิตใหม่ด้วยกัน', fn: () => {} }] }); } else { df = -4; dr = -10; line = 'รักนะ แต่เรื่องนี้เร็วไป...'; g.needs.add({ stress: 15, happy: -10 }); } g.missions.check(); }
    else if (s.special === 'movein') { if (ok) { n.home = g.s.player.home; df = 8; dr = 8; line = 'เอาสิ เดี๋ยวไปเก็บของ!'; this.remember(id, 'ย้ายมาอยู่ด้วยกัน', 20); } else { line = 'ขออยู่ที่เดิมก่อนดีกว่า'; df = -2; } }
    else if (s.special === 'favor') { const m = g.missions.offerFavor(n); line = m ?? 'ตอนนี้ยังไม่มีนะ แต่ขอบใจที่ถาม'; df = 2; }
    else {
      const k = ok ? 1 : -0.45; df = s.f * k; dr = (s.r ?? 0) * (ok ? 1 : -0.6); const set = s.cat === 'romance' ? 'romance' : sid === 'joke' ? 'joke' : sid === 'greet' ? 'greet' : 'friendly'; line = pick(LINES[set][ok ? 'ok' : 'no']);
      if (sid === 'greet') this.meet(id, 0); if (s.learn && ok) line = this.learn(n, r); if (sid === 'kiss' && ok) this.remember(id, 'จูบ', 12); if (sid === 'secret' && ok) this.remember(id, 'แลกความลับกัน', 10);
      if (s.cat === 'romance' && ok) for (const w of g.npcs.near()) if (w.id !== id && g.s.rels[w.id]?.dating) { this.change(w.id, -20, -25, 'เห็นคุณจีบคนอื่นต่อหน้า'); g.bus.emit('speech', { who: w.id, text: 'นี่มันอะไรกัน!' }); }
    }
    this.change(id, df, dr); g.bus.emit('sfx', ok && s.cat !== 'mean' ? 'pop' : 'low'); return { ok, line, df, dr, end: r.anger > 45 };
  }
  private learn(n: Npc, r: Rel) {
    const all = [...n.traits.map(t => 't:' + t), ...n.likes.map(t => 'l:' + t), ...n.dislikes.map(t => 'd:' + t), 'bio', ...(n.job ? ['job'] : [])].filter(k => !r.known.includes(k)); if (!all.length) return 'รู้จักเราดีกว่าเพื่อนบางคนอีกนะเนี่ย';
    const k = pick(all); r.known.push(k); const v = k.slice(2);
    return k === 'bio' ? n.bio : k === 'job' ? `ทำงานเป็น${n.job!.title}ที่ ${this.g.world.byId.get(n.job!.place)!.name}` : k[0] === 't' ? `คนชอบบอกว่าเราเป็นคน${TRAITS[v].name}` : k[0] === 'l' ? `ถ้าว่างเราชอบเรื่อง${LIKES[v]}มาก` : `บอกตรง ๆ ไม่ค่อยอินเรื่อง${LIKES[v]}`;
  }
  private topic(n: Npc, r: Rel, t: string): SocialResult {
    const like = n.likes.includes(t), no = n.dislikes.includes(t), key = 'topic:' + t, b = r.bore[key] ?? 0; r.bore[key] = b + 1; const line = fmt(pick(LINES[like ? 'likeTopic' : no ? 'dislikeTopic' : 'neutralTopic']), { t: LIKES[t] });
    const df = like ? Math.max(2, 13 - b * 4) : no ? -7 : Math.max(0, 3 - b); if (like && !r.known.includes('l:' + t)) r.known.push('l:' + t); if (no && !r.known.includes('d:' + t)) r.known.push('d:' + t); this.change(n.id, df, like && r.r > 10 ? 2 : 0); return { ok: !no, line, df, dr: 0 };
  }
  private gift(n: Npc, r: Rel, item: string): SocialResult {
    if (!this.g.eco.take(item)) return { ok: false, line: '...', df: 0, dr: 0 }; const i = ITEMS[item]; this.g.stat('gifts'); let df = i.gift ?? Math.min(10, i.price / 60), dr = r.r > 10 || r.dating ? i.romance ?? 0 : 0;
    const like = i.tag && n.likes.includes(i.tag), no = i.tag && n.dislikes.includes(i.tag); if (like) df *= 1.8; if (no) df = -4; const recent = r.bore.gift ?? 0; if (df > 0) df /= 1 + recent * 0.6; r.bore.gift = recent + 1; r.anger = clamp(r.anger - 20);
    this.remember(n.id, `ได้รับ${i.name}`, df); this.change(n.id, df, dr); return { ok: !no, line: like ? `${i.name}! รู้ได้ไงว่าชอบ ขอบคุณมากนะ` : no ? `อ๋อ... ${i.name}เหรอ ขอบใจนะ` : `ขอบคุณสำหรับ${i.name}นะ`, df, dr };
  }
  private fade() { for (const id in this.g.s.rels) { const r = this.g.s.rels[id]; r.anger = clamp(r.anger - 18); for (const k in r.bore) { r.bore[k] = Math.max(0, r.bore[k] - 2); if (!r.bore[k]) delete r.bore[k]; }
    const idle = (this.g.s.time - r.last) / 1440; if (idle > 3 && !r.family) { r.f -= Math.sign(r.f) * 1.2; if (r.r > 0) r.r = Math.max(0, r.r - 1.6); }
    if ((r.dating || r.married) && r.r < 12) { r.dating = r.married = false; this.g.msg(this.g.npcs.name(id), 'เราห่างกันเกินไปแล้ว... ขอจบตรงนี้นะ'); const n = this.g.npcs.get(id)!; if (n.home === this.g.s.player.home) this.g.npcs.rehome(n); } } }
}
