/** บทนำ เป้าหมายชีวิต ความปรารถนา คำขอ งานส่งของ นัดหมาย เหตุการณ์สุ่ม และเทศกาล */
import { BUSINESSES, CAREERS, CARS, EVENTS, ITEMS, MISSIONS, SKILLS, type GameEvent } from '../core/content';
import type { Game } from '../core/Game';
import type { Mission, Npc } from '../core/types';
import { chance, clamp, dist, fmt, hhmm, irand, pick, rand, short, shuffle } from '../core/util';
const HANG_T = ['cafe', 'noodle', 'restaurant', 'park', 'beach', 'mall', 'nightmarket', 'cinema', 'bar', 'beachbar', 'arcade', 'club'];

export class MissionManager {
  constructor(private g: Game) {
    g.bus.on('minute10', () => this.tick()); g.bus.on('hour', h => this.hourly(h)); g.bus.on('day', d => this.newDay(d)); g.bus.on('stat', () => (this.dirty = true)); g.bus.on('money', () => (this.dirty = true));
  }
  private dirty = false;
  update() { if (this.dirty) { this.dirty = false; this.check(); } this.gigTick(); }
  metric(k: string): number {
    const s = this.g.s, p = s.player, R = Object.entries(s.rels); const [a, b] = k.split(':');
    switch (a) {
      case 'met': return R.filter(([, r]) => r.met && !r.family).length; case 'friends': return R.filter(([, r]) => r.f >= 35 && !r.family).length; case 'closefriends': return R.filter(([, r]) => r.f >= 70 && !r.family).length;
      case 'dating': return R.some(([, r]) => r.dating) ? 1 : 0; case 'married': return R.some(([, r]) => r.married) ? 1 : 0; case 'kids': return this.g.npcs.kids().length; case 'hasjob': case 'job': return p.job ? 1 : 0; case 'joblevel': return p.job ? p.job.level + 1 : 0;
      case 'visited': return s.visited.length; case 'cars': return p.cars.length; case 'cars4': return p.cars.filter(c => !['scooter', 'moto', 'bicycle'].includes(c.model)).length; case 'movedout': return p.home !== 'home_room' || p.owned.length ? 1 : 0; case 'money': return p.money; case 'networth': return this.g.eco.networth;
      case 'fame': return p.fame; case 'happiness': return p.happiness; case 'skill': return p.skills[b] ?? 0; case 'biz': return Object.keys(p.biz).filter(x => !b || BUSINESSES[x].food).length; case 'shifts': return (s.stats.shifts ?? 0) + (s.stats.gigs ?? 0); default: return s.stats[k] ?? 0;
    }
  }
  progress(m: Mission) { return clamp((this.metric(m.m) - m.base) / m.n, 0, 1); }
  private add(m: Mission) { this.g.s.missions.push(m); }
  begin() { this.nextGoal(); this.newWish(); this.newWish(); this.rollGigs(); }
  private nextGoal() { const s = this.g.s, d = MISSIONS.goals[s.player.goal][s.goalIdx]; if (d) this.add({ id: 'goal' + s.goalIdx, kind: 'goal', title: 'เป้าหมายชีวิต', desc: d[0], m: d[1], n: d[2], base: 0, money: [3000, 15000, 80000][s.goalIdx], happy: 20 }); }
  newWish() { const s = this.g.s, have = s.missions.filter(m => m.kind === 'wish').map(m => m.desc), o = MISSIONS.wishes.filter((w: any[]) => !have.includes(w[0])), w = pick(o) as any[]; this.add({ id: 'w' + s.counters.id++, kind: 'wish', title: 'อยากลอง', desc: w[0], m: w[1], n: w[2], base: this.metric(w[1]), money: w[3], happy: w[4], due: s.time + 2880 }); }
  dropWish(id: string) { const s = this.g.s, i = s.missions.findIndex(m => m.id === id && m.kind === 'wish'); if (i >= 0) { s.missions.splice(i, 1); this.newWish(); } }
  check() {
    const s = this.g.s; for (const m of [...s.missions]) {
      if (m.kind === 'favor') { if (m.item && (s.player.inv[m.item] ?? 0) >= m.n) continue; continue; } if (this.progress(m) < 1) continue; s.missions.splice(s.missions.indexOf(m), 1); this.reward(m); if (m.kind === 'goal') { s.goalIdx++; if (s.goalIdx >= 3) this.g.bus.emit('dialog', { title: 'เป้าหมายชีวิตสำเร็จ', text: 'คุณทำสิ่งที่ตั้งใจไว้ตั้งแต่วันแรกได้แล้ว เมืองนี้ยังเปิดให้ใช้ชีวิตต่อได้เรื่อย ๆ', icon: 'trophy', choices: [{ label: 'ใช้ชีวิตต่อ', fn: () => {} }] }); this.nextGoal(); } else this.newWish(); this.check(); return;
    }
  }
  private reward(m: Mission) { this.g.s.doneMissions.push(m.desc); if (m.money) this.g.eco.earn(m.money, 'สำเร็จ: ' + m.desc); this.g.needs.add({ happy: m.happy, stress: -5 }); this.g.bus.emit('toast', { text: `สำเร็จ: ${m.desc} +฿${m.money.toLocaleString()}`, icon: 'badge-check', tone: 'good' }); this.g.bus.emit('sfx', 'win'); }
  /** ที่นัดเจอ: สาขาใกล้ที่สุดของแต่ละชนิดในย่านที่ปลดล็อก */
  hangs(): string[] { const [x, z] = this.g.traffic.pos(); return HANG_T.map(t => this.g.world.near(t, x, z)?.id).filter((v): v is string => !!v); }
  // ── คำขอจาก NPC ──
  offerFavor(n: Npc): string | null {
    const s = this.g.s, cur = s.missions.find(m => m.kind === 'favor' && m.npc === n.id);
    if (cur) { if ((s.player.inv[cur.item!] ?? 0) >= cur.n) { this.g.eco.take(cur.item!, cur.n); s.missions.splice(s.missions.indexOf(cur), 1); this.g.rels.change(n.id, 16, 0, `ช่วยหา${ITEMS[cur.item!].name}ให้`); this.g.stat('favors'); this.reward(cur); return `ได้มาจริงด้วย! นี่ค่าตอบแทน ฿${cur.money}`; } return `ยังรอ${ITEMS[cur.item!].name} ${cur.n} ชิ้นอยู่นะ`; }
    if (s.missions.filter(m => m.kind === 'favor').length >= 3 || chance(0.35)) return null;
    const pool = Object.keys(ITEMS).filter(k => (ITEMS[k].ing || ITEMS[k].fish || (ITEMS[k].gift && ITEMS[k].price < 700)) && k !== 'fish_big'), item = pick(pool), c = ITEMS[item], q = c.price < 100 ? irand(2, 4) : 1, money = Math.round((c.price * q * 1.6 + 90) / 10) * 10;
    this.add({ id: 'f' + s.counters.id++, kind: 'favor', title: `คำขอจาก${short(n.name)}`, desc: `หา${c.name} ${q} ชิ้นมาให้ แล้วคุยกับ${short(n.name)}อีกครั้ง`, m: '', n: q, base: 0, money, happy: 6, npc: n.id, item, due: s.time + 4320 }); return `จริง ๆ อยากได้${c.name}สัก ${q} ชิ้น ถ้าหามาได้จะให้ ฿${money}`;
  }
  // ── งานส่งของ ──
  rollGigs() { const g = this.g, [X, Z] = g.traffic.pos(), open = g.world.places.filter(p => !p.home && !p.npcHome && !p.outdoor && !p.gen && !p.secret && !['toilet', 'police', 'temple'].includes(p.type) && g.world.unlocked(p.district) && dist(p.door[0], p.door[1], X, Z) < 650 && g.world.isOpen(p) && g.world.isOpen(p, g.s.time + 90)), cargo = g.s.player.cars.some(c => CARS[c.model].cargo); g.s.gigOffers = []; if (open.length < 2) return; for (let i = 0; i < 4; i++) { const [a, b] = shuffle(open), d = dist(a.door[0], a.door[1], b.door[0], b.door[1]); g.s.gigOffers.push({ id: g.s.counters.id++, from: a.id, to: b.id, pay: Math.round((90 + d * 0.75) * rand(0.9, 1.25) * (cargo ? 1.3 : 1) / 10) * 10, due: Math.round(45 + d * 0.55), picked: false, what: pick(['กล่องพัสดุ', 'ข้าวกล่อง', 'เอกสารด่วน', 'ดอกไม้', 'อะไหล่', 'เค้กวันเกิด']) }); } }
  takeGig(id: number) { const s = this.g.s; if (s.gig) return; const i = s.gigOffers.findIndex(g => g.id === id); s.gig = s.gigOffers.splice(i, 1)[0]; s.gig.due += s.time + 40; this.g.waypoint(s.gig.from); this.g.bus.emit('toast', { text: `ไปรับ${s.gig.what}ที่ ${this.g.world.byId.get(s.gig.from)!.name}`, icon: 'package' }); }
  dropGig() { this.g.s.gig = null; this.g.s.player.rep = clamp(this.g.s.player.rep - 2); this.g.waypoint(null); }
  private gigTick() {
    const s = this.g.s, j = s.gig, p = s.player; if (!j) return; if (s.time > j.due) { s.gig = null; p.rep = clamp(p.rep - 3); this.g.waypoint(null); this.g.bus.emit('toast', { text: 'ส่งของไม่ทันเวลา ลูกค้ายกเลิก', icon: 'package-x', tone: 'bad' }); return; } if (p.place && p.place !== (j.picked ? j.to : j.from)) return;
    const q = this.g.world.byId.get(j.picked ? j.to : j.from)!; if (!p.place && dist(p.x, p.z, q.door[0], q.door[1]) > 9) return;
    if (!j.picked) { j.picked = true; this.g.waypoint(j.to); this.g.bus.emit('sfx', 'pop'); this.g.bus.emit('toast', { text: `รับ${j.what}แล้ว ส่งที่ ${this.g.world.byId.get(j.to)!.name} ก่อน ${hhmm(j.due)}`, icon: 'package-check', tone: 'good' }); } else { const tip = Math.round(j.pay * clamp((j.due - s.time) / 200, 0, 0.3)); s.gig = null; this.g.waypoint(null); this.g.eco.earn(j.pay + tip, 'ค่าส่งของ'); p.rep = clamp(p.rep + 0.6); this.g.stat('gigs'); this.g.bus.emit('toast', { text: `ส่งสำเร็จ ได้ ฿${j.pay}${tip ? ` + ทิป ฿${tip}` : ''}`, icon: 'package-check', tone: 'good' }); }
  }
  // ── นัดหมาย ──
  schedule(npc: string, place: string, time: number, kind: 'hang' | 'date') { const s = this.g.s; s.appts.push({ id: s.counters.id++, npc, place, time, kind, state: 'wait' }); this.g.bus.emit('toast', { text: `นัด${short(this.g.npcs.name(npc))} ที่ ${this.g.world.byId.get(place)!.name} เวลา ${hhmm(time)}`, icon: 'calendar-check', tone: 'good' }); }
  slots(place: string): number[] { const w = this.g.world, p = w.byId.get(place)!, t = Math.ceil(this.g.s.time / 60) * 60, o: number[] = []; for (let h = 1; h < 30 && o.length < 5; h++) { const x = t + h * 60, hr = (x % 1440) / 60; if (hr < 8 && hr > 2) continue; if (w.isOpen(p, x) && w.isOpen(p, x + 60) && (!p.outdoor || (hr > 6 && hr < 20))) { if (!o.length || x - o[o.length - 1] >= 120) o.push(x); } } return o; }
  /** ชวนผ่านหน้าคุยหรือโทรศัพท์ คืนประโยคตอบ */
  invite(npc: string, place: string, time: number, kind: 'hang' | 'date'): { ok: boolean; line: string } {
    const g = this.g, n = g.npcs.get(npc)!, r = g.rels.get(npc); if (g.s.appts.some(a => a.state === 'wait' && a.npc === npc)) return { ok: false, line: 'เรามีนัดกันอยู่แล้วนี่นา' }; const j = n.job, d = Math.floor(time / 1440), h = (time % 1440) / 60; if (j && j.days.includes((d + 1) % 7) && h > j.start - 1.5 && h < j.end) return { ok: false, line: `ช่วงนั้นติดงานน่ะ เลิก ${j.end % 24}:00` };
    if (chance(clamp(0.5 + r.f / 150 + (kind === 'date' ? r.r / 140 - 0.15 : 0) + g.rels.memoryBias(npc) - r.anger / 100, 0.05, 0.97))) { this.schedule(npc, place, time, kind); return { ok: true, line: kind === 'date' ? 'เดตเหรอ... ได้สิ แล้วเจอกันนะ' : 'ไปสิ! แล้วเจอกัน' }; } g.rels.change(npc, -1, 0); return { ok: false, line: 'ช่วงนี้ไม่ค่อยสะดวกเลย ขอโทษนะ' };
  }
  private tick() {
    const s = this.g.s; for (const m of [...s.missions]) if (m.due && s.time > m.due) { s.missions.splice(s.missions.indexOf(m), 1); if (m.kind === 'wish') this.newWish(); else if (m.npc) { this.g.rels.change(m.npc, -6, 0, 'รับปากแล้วไม่ทำ'); this.g.bus.emit('toast', { text: m.title + ' หมดเวลาแล้ว', icon: 'clock', tone: 'bad' }); } }
    for (const a of s.appts) { if (a.state !== 'wait') continue; const n = this.g.npcs.get(a.npc); if (!n) { a.state = 'missed'; continue; } if (s.time > a.time - 25 && s.time < a.time + 60 && n.place === a.place && this.g.npcs.playerAt(a.place) && !this.g.actions.busy) { a.state = 'done'; this.meetup(a.kind, n, a.place, s.time - a.time); } else if (s.time > a.time + 60) { a.state = 'missed'; this.g.rels.change(a.npc, a.kind === 'date' ? -20 : -12, a.kind === 'date' ? -18 : 0, 'ผิดนัด'); this.g.msg(n.name, a.kind === 'date' ? 'รอตั้งชั่วโมงนะ... ขอบคุณที่ทำให้รู้' : 'ไม่มาก็น่าจะบอกกันหน่อย'); n.act.until = s.time; } }
    s.appts = s.appts.filter(a => a.state === 'wait' || s.time - a.time < 2880);
    if (s.time - s.counters.lastEvent > 170 && !this.g.actions.busy && !this.g.vehicles.driving && !this.g.traffic.ride && !this.g.s.wanted && !['fight', 'chase', 'steal', 'lose', 'deliver'].includes(this.g.story.step?.k ?? '') && !this.g.story.timeLeft && chance(0.07)) this.fireRandom();
  }
  private meetup(kind: string, n: Npc, place: string, late: number) {
    const g = this.g, nm = short(n.name), date = kind === 'date', done = (f: number, r: number, need: Record<string, number>, mem: string, cost: number, min: number, line: string) => () => { if (cost && !g.eco.spend(cost, date ? 'ค่าเดต' : 'เที่ยวกับเพื่อน')) { f = 3; r = 0; line = `${nm} ออกให้เอง แต่คุณรู้สึกเกรงใจ`; } g.actions.run({ id: 'hang', label: `${date ? 'เดต' : 'เที่ยว'}กับ${nm}`, icon: date ? 'heart' : 'users', anim: place.startsWith('club') ? 'dance' : 'talk', mins: min, ff: 6, need, onDone: full => { if (!full) f *= 0.4; n.needs.fun = clamp(n.needs.fun + 30); n.needs.social = clamp(n.needs.social + 40); g.rels.change(n.id, f, date ? r : 0, mem); g.stat(date ? 'dates' : 'hangs'); g.bus.emit('toast', { text: line, icon: date ? 'heart' : 'users', tone: f > 0 ? 'good' : 'bad' }); } }); };
    const l = LIKED(n, place), k = l ? 1.4 : 1, lt = late > 25; g.bus.emit('dialog', { title: date ? `เดตกับ${nm}` : `เจอกับ${nm}`, npc: n.id, text: (lt ? `${nm} มองนาฬิกา “มาช้านะ” ` : `${nm} โบกมือให้จากไกล ๆ `) + (l ? 'ดูท่าที่นี่จะเป็นที่โปรดของเขาด้วย' : 'จะใช้เวลาด้วยกันแบบไหนดี'), choices: [
      { label: date ? 'เลี้ยงมื้อพิเศษ (฿600)' : 'เลี้ยงของอร่อย (฿250)', fn: done(18 * k - (lt ? 6 : 0), 20 * k, { hunger: 50, fun: 25, social: 45, stress: -18 }, date ? 'เดตมื้อพิเศษ' : 'ไปกินข้าวด้วยกัน', date ? 600 : 250, 90, `${nm} ยิ้มไม่หุบทั้งมื้อ`) },
      { label: 'เดินคุยกันยาว ๆ', fn: done(14 * k - (lt ? 6 : 0), 15 * k, { fun: 18, social: 50, stress: -20, energy: -6 }, 'เดินคุยกันยาว', 0, 80, 'คุยกันจนลืมดูเวลา') },
      { label: 'บอกว่าอยู่ได้แป๊บเดียว', fn: done(-2, -4, { social: 12 }, 'มานัดแค่แป๊บเดียว', 0, 15, `${nm} ดูเสียดาย แต่ก็เข้าใจ`) }] });
  }
  // ── เหตุการณ์สุ่ม ──
  private seen: Record<string, number> = {};
  private fits(e: GameEvent) {
    const at = this.seen[e.id], wait = (e.need === 'lowhealth' ? 2.5 : 1.5) * 1440; if (at !== undefined && this.g.s.time >= at && this.g.s.time - at < wait) return false;
    const g = this.g, s = g.s, p = s.player, h = g.time.hour; if (e.hours && !((h >= e.hours[0] && h < e.hours[1]) || h + 24 < e.hours[1])) return false; if (e.where === 'out' && p.place) return false; if (e.where === 'home' && p.place !== p.home) return false; if (e.phone && (h < 8 || h > 23)) return false;
    switch (e.need) { case 'money5000': return p.money >= 5000; case 'money2500': return p.money >= 2500; case 'fame15': return p.fame >= 15; case 'lowhealth': return p.health < 60; case 'offer': return !!this.offer(); } return true;
  }
  private offer(): [string, number] | null { const p = this.g.s.player, o: [string, number][] = []; for (const id in CAREERS) for (let l = 1; l < 4; l++) if (!this.g.career.missing(id, l).length && (p.job ? CAREERS[id].levels[l].pay > this.g.career.level()!.pay * 1.1 && id !== p.job.id : l >= 1)) o.push([id, l]); return o.sort((a, b) => CAREERS[b[0]].levels[b[1]].pay - CAREERS[a[0]].levels[a[1]].pay)[0] ?? null; }
  private cast(who: string): Npc[] | null {
    const g = this.g, A = g.s.npcs.filter(n => !n.kid && n.act.type !== 'sleep'), R = g.s.rels, one = (l: Npc[]) => (l.length ? [pick(l)] : null);
    if (who === 'none') return []; if (who === 'friend') return one(A.filter(n => (R[n.id]?.f ?? 0) >= 30)); if (who === 'romance') return one(A.filter(n => (R[n.id]?.r ?? 0) >= 25)); if (who === 'dating') return one(A.filter(n => R[n.id]?.dating && g.s.time - R[n.id].last > 900)); if (who === 'pair') { const l = g.npcs.near(45).filter(n => !n.kid); return l.length >= 2 ? shuffle(l).slice(0, 2) : null; } return one(A.filter(n => R[n.id]?.met));
  }
  fireRandom(force?: string) {
    const opts = EVENTS.filter(e => force ? e.id === force : this.fits(e)).map(e => ({ e, c: this.cast(e.who) })).filter(o => o.c); let r = rand(opts.reduce((a, o) => a + o.e.w, 0)); for (const o of opts) if ((r -= o.e.w) <= 0) { this.g.s.counters.lastEvent = this.g.s.time; this.seen[o.e.id] = this.g.s.time; this.show(o.e, o.c!); return true; } return false;
  }
  private show(e: GameEvent, c: Npc[]) {
    const g = this.g, off = e.need === 'offer' ? this.offer() : null, romance = e.who === 'romance', place = c[0] ? pick(this.hangs().filter(id => this.slots(id).length && (LIKED(c[0], id) || chance(0.4)))) ?? 'park' : 'park', when = this.slots(place)[0] ?? g.s.time + 120;
    const v = { npc: c[0] ? short(c[0].name) : '', npc2: c[1] ? short(c[1].name) : '', place: `${g.world.byId.get(place)!.name} (${hhmm(when)})`, career: off ? CAREERS[off[0]].name : '', jobtitle: off ? CAREERS[off[0]].levels[off[1]].title : '' };
    g.bus.emit('sfx', e.phone ? 'ring' : 'pop'); if (e.phone) g.msg(c[0]?.name ?? 'ฝ่ายบุคคล', fmt(e.text, v).replace(/[“”]/g, ''));
    g.bus.emit('dialog', { title: fmt(e.title, v), text: fmt(e.text, v), npc: c[0]?.id, icon: e.phone ? 'phone-incoming' : 'sparkles', choices: e.choices.map(ch => ({ label: fmt(ch.label, v), hint: ch.skill ? 'ใช้' + SKILLS[ch.skill][0] : undefined, fn: () => g.resolve(ch, { npc: c[0]?.id, npc2: c[1]?.id, place, when, kind: romance ? 'date' : 'hang', offer: off, v }) })) });
  }
  // ── รายชั่วโมง / รายวัน ──
  private hourly(h: number) { const s = this.g.s; if (h % 3 === 0) this.rollGigs(); const f = s.festival; if (f && f.day === this.g.time.day && h === 16) { this.g.msg('กรุงเทพมหานคร', `งานวัดกลางกรุงเริ่มแล้วที่${this.g.world.byId.get(f.place)!.name} ถึงห้าทุ่ม`); this.g.bus.emit('toast', { text: `งานเทศกาลเริ่มแล้วที่${this.g.world.byId.get(f.place)!.name}`, icon: 'party-popper', tone: 'good' }); }
    if (f && f.day === this.g.time.day && h >= 16 && h < 23 && this.g.npcs.playerAt(f.place)) { this.g.needs.add({ fun: 14, social: 10, stress: -8 }); this.g.stat('festival'); }
    for (const a of s.appts) if (a.state === 'wait' && a.time - s.time <= 60 && a.time - s.time > 0) this.g.bus.emit('toast', { text: `ใกล้ถึงนัดกับ${short(this.g.npcs.name(a.npc))} ที่${this.g.world.byId.get(a.place)!.name}`, icon: 'alarm-clock' }); }
  private newDay(d: number) { if ((d + 1) % 7 === 6 || d % 4 === 3) this.g.s.festival = { day: d, place: this.g.world.unlocked('SLM') && d % 2 ? 'park_lum' : 'park' }; }
}
const PL: Record<string, string[]> = { cafe: ['coffee', 'books'], noodle: ['food'], restaurant: ['food', 'money'], park: ['nature', 'fitness'], beach: ['beach', 'fishing'], mall: ['fashion', 'tech'], nightmarket: ['food', 'fashion'], cinema: ['movies', 'art'], bar: ['nightlife', 'music'], beachbar: ['beach', 'music'], arcade: ['games', 'tech'], club: ['nightlife', 'music'] };
const LIKED = (n: Npc, place: string) => (PL[place.replace(/_.*|\d+$/, '')] ?? []).some(t => n.likes.includes(t));
