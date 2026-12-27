import { beforeEach, describe, expect, it } from 'vitest';
import { Game } from '../src/core/Game';
import { ACTS, CAREERS, EVENTS, OBJS, RECIPES } from '../src/core/content';
import { defaultLook } from '../src/systems/CharacterManager';
import { CITY_D, CITY_W } from '../src/systems/WorldManager';
import type { Dialog } from '../src/core/EventBus';

let g: Game, dialogs: Dialog[], toasts: string[], pickIdx = 0;
beforeEach(() => {
  g = new Game(); g.actions.autoArrive = true; dialogs = []; toasts = []; pickIdx = 0;
  g.bus.on('dialog', d => { dialogs.push(d); (d.choices[pickIdx] ?? d.choices[0]).fn(); }); g.bus.on('toast', t => toasts.push(t.text));
  g.create({ name: 'ทดสอบ', gender: 'x', age: 24, look: defaultLook(), traits: ['outgoing', 'genius'], goal: 'worker' }); g.s.settings.autonomy = false;
});
const run = (mins: number) => { for (let i = 0; i < mins; i++) g.update(1); };
const go = (id: string) => g.enterPlace(id, true);
const topUp = () => { for (const k in g.s.player.needs) (g.s.player.needs as any)[k] = k === 'stress' ? 5 : 90; g.s.player.health = 95; };
const finish = (max = 5000) => { let i = 0; while (g.actions.current && i++ < max) g.update(0.5); };

describe('ความต้องการและกิจกรรม', () => {
  it('ลดลงตามเวลาแม้ไม่ทำอะไร', () => { const a = { ...g.s.player.needs }; run(180); const b = g.s.player.needs; for (const k of ['hunger', 'energy', 'hygiene', 'social', 'fun'] as const) expect(b[k]).toBeLessThan(a[k]); });
  it('อาบน้ำทำให้สะอาด และจบบทนำข้อแรก', () => { g.actions.request('shower'); finish(); expect(g.s.player.needs.hygiene).toBeGreaterThan(90); expect(g.s.storyIdx).toBe(1); });
  it('นอนเต็มอิ่มฟื้นพลังงานและกินเวลาจริง', () => { g.s.player.needs.energy = 15; const t = g.s.time; g.actions.request('sleep'); finish(); expect(g.s.player.needs.energy).toBeGreaterThan(95); expect(g.s.time - t).toBeGreaterThan(300); });
  it('ปล่อยให้หมดแรงแล้วไปตื่นที่โรงพยาบาล', () => { g.s.player.needs.energy = 0.05; run(10); expect(g.s.player.place).toBe('hospital'); });
  it('ทุกกิจกรรมที่ไม่เปิดหน้าต่างทำจนจบได้', () => { for (const id in ACTS) { if (ACTS[id].start) continue; topUp(); g.s.player.needs.energy = 60; g.s.player.money = 1e5; g.s.player.skills.creativity = 5; g.s.player.inv = { snack: 3, guitar_item: 1, rod: 1 }; g.s.weather.kind = 'clear'; g.s.weather.until = 1e9; if (id === 'playkid' && !g.npcs.kids().length) g.npcs.adopt('หนูนา', 'f'); expect(g.actions.request(id), id).toBe(true); finish(); expect(g.s.stats['act:' + id], id).toBeGreaterThan(0); } });
});
describe('เศรษฐกิจและงาน', () => {
  it('ทุกอาชีพสมัครและทำงานได้จนได้เงิน', () => { for (const id in CAREERS) { const c = CAREERS[id]; g.s.player.job = null; g.career.apply(id, 0); g.s.time = Math.ceil(g.s.time / 10080) * 10080 + ((c.days[1] + 6) % 7) * 1440 + c.levels[0].start * 60 + 1; g.s.player.job!.lastDay = g.time.day - 1; topUp(); g.s.player.drunk = 0; go(c.place); const m = g.s.player.money; expect(g.actions.why('work'), id).toBeNull(); g.actions.request('work'); finish(); expect(g.s.player.money, id).toBeGreaterThan(m); g.actions.clear(); } });
  it('ผลงานถึงเกณฑ์แล้วเลื่อนขั้น', () => { g.career.apply('business', 0); g.s.player.skills.logic = 5; g.s.player.job!.perf = 99; g.career.review(); expect(g.s.player.job!.level).toBe(1); });
  it('ขาดงานสามครั้งโดนไล่ออก', () => { g.career.apply('factory', 0); for (let d = 0; d < 6 && g.s.player.job; d++) { topUp(); for (let i = 0; i < 1440; i++) { g.time.advance(1); } } expect(g.s.player.job).toBeNull(); });
  it('บิลมาทุกสามวันและจ่ายได้', () => { for (let i = 0; i < 3; i++) g.time.advance(1440); expect(g.eco.due).toBeGreaterThan(900); g.s.player.money = 9999; g.eco.payBills(); expect(g.eco.due).toBe(0); });
  it('ทำอาหารทุกสูตรได้', () => { for (const r of RECIPES) { g.s.player.skills.cooking = 9; g.s.player.inv = { ...r.ing }; g.s.player.needs.hunger = 10; g.eco.cook(r.id, 0.9); finish(); expect(g.s.player.needs.hunger, r.id).toBeGreaterThan(30); } });
  it('ธุรกิจ หุ้น บ้าน รถ เดินครบวงจร', () => {
    g.s.player.money = 5e6; expect(g.eco.startBiz('cart')).toBe(true); g.eco.trade('NATEE', 10); g.time.advance(1440); expect(g.s.player.biz.cart.hist.length).toBe(1); g.eco.trade('NATEE', -10); expect(g.s.player.stocks.NATEE).toBeUndefined();
    expect(g.eco.buyHome('home_town')).toBe(true); g.eco.moveTo('home_town'); expect(g.world.objectsIn('home_town').length).toBeGreaterThan(5); expect(g.vehicles.buy('sport', '#f00')).toBe(true); expect(g.eco.networth).toBeGreaterThan(1e6);
  });
});
describe('ความสัมพันธ์', () => {
  it('จากคนแปลกหน้าถึงแต่งงาน และเลิกได้', () => {
    const id = 'mint', r = g.rels.get(id); g.rels.do(id, 'greet'); expect(r.met).toBe(true); g.rels.change(id, 90, 90); g.npc(id).mood = 95; for (let i = 0; i < 40 && !r.dating; i++) { r.bore = {}; g.rels.change(id, 20, 30); g.rels.do(id, 'goout'); } expect(r.dating).toBe(true);
    for (let i = 0; i < 40 && !r.married; i++) { r.bore = {}; r.anger = 0; g.rels.change(id, 40, 60); g.s.player.inv.ring = 1; g.rels.do(id, 'propose'); } expect(r.married).toBe(true); expect(g.npc(id).home).toBe(g.s.player.home); g.rels.do(id, 'breakup'); expect(r.dating).toBe(false);
  });
  it('อดีตถ่วงโอกาสในอนาคต', () => { g.rels.meet('ake', 30); const a = g.rels.odds('ake', 'chat'); g.rels.remember('ake', 'หักหลัง', -60); expect(g.rels.odds('ake', 'chat')).toBeLessThan(a); });
  it('เด็กไม่มีตัวเลือกโรแมนติกหรือรุนแรง', () => { const k = g.npcs.adopt('ต้นกล้า', 'm'), s = g.rels.available(k.id); for (const x of ['flirt', 'kiss', 'hold', 'date', 'goout', 'propose', 'insult', 'argue', 'movein']) expect(s).not.toContain(x); g.rels.change(k.id, 0, 50); expect(g.rels.get(k.id).r).toBe(0); });
  it('ผิดนัดมีผลเสีย ไปตามนัดมีผลดี', () => {
    const t = 1440 * 5 + 15 * 60; g.rels.meet('tawan', 40); g.missions.schedule('tawan', 'cafe', g.s.time + 120, 'hang'); for (let i = 0; i < 220; i++) { topUp(); g.simulate(1); } expect(g.rels.get('tawan').mem.some(m => m.k === 'ผิดนัด')).toBe(true);
    g.s.time = t; g.s.weather.kind = 'clear'; g.missions.schedule('kim', 'cafe', t + 60, 'hang'); g.rels.meet('kim', 30); go('cafe'); for (let i = 0; i < 260 && !g.s.stats.hangs; i++) { topUp(); g.update(1); } expect(g.s.stats.hangs).toBeGreaterThan(0);
  });
});
describe('โลกและ NPC', () => {
  it('สร้าง 82 คน มีบ้าน งาน (หรือว่างอิสระ) นิสัยครบ', () => { expect(g.s.npcs.length).toBe(82); expect(new Set(g.s.npcs.map(n => n.name)).size).toBe(82); for (const n of g.s.npcs) { expect(g.world.byId.has(n.home)).toBe(true); if (n.job) expect(g.world.byId.has(n.job.place)).toBe(true); expect(n.traits.length).toBe(2); expect(n.age).toBeGreaterThanOrEqual(18); } });
  it('หนึ่งสัปดาห์: ไปทำงาน เที่ยว นอน และสร้างความสัมพันธ์กันเอง', () => {
    const seen: Record<string, number> = {}; let noonWork = 0, nightSleep = 0; for (let i = 0; i < 1440 * 7; i++) { if (i % 60 === 0) topUp(); g.simulate(1); if (i % 30) continue; for (const n of g.s.npcs) seen[n.act.type] = (seen[n.act.type] ?? 0) + 1; const h = g.time.hour; if (g.time.dow === 3 && Math.floor(h) === 10) noonWork = g.s.npcs.filter(n => n.act.type === 'work').length; if (Math.floor(h) === 2) nightSleep = Math.max(nightSleep, g.s.npcs.filter(n => n.act.type === 'sleep').length); }
    console.log(seen, { noonWork, nightSleep, news: g.s.news.length }, g.s.news.slice(0, 6).map(n => n.text)); expect(noonWork).toBeGreaterThan(14); expect(nightSleep).toBeGreaterThan(18); for (const k of ['work', 'sleep', 'eat', 'relax', 'drink', 'lunch', 'shop']) expect(seen[k], k).toBeGreaterThan(0); expect(g.s.news.length).toBeGreaterThan(3); const mood = g.s.npcs.reduce((a, n) => a + n.mood, 0) / g.s.npcs.length; expect(mood).toBeGreaterThan(40);
  });
  it('เดินทางถึงที่หมายและไม่ออกนอกเมือง', () => { const n = g.npc('ploy'); g.npcs.goTo(n, 'club', { type: 'dance', label: '', until: g.s.time + 500 }); for (let i = 0; i < 120 && n.travel; i++) { g.npcs.update(1); expect(n.x).toBeGreaterThan(-20); expect(n.x).toBeLessThan(CITY_W + 20); expect(n.z).toBeLessThan(CITY_D + 120); } expect(n.place).toBe('club'); });
  it('จราจรเดินได้นาน ๆ โดยไม่ค้างทั้งระบบ', () => { g.exitPlace(); let moved = 0; const last = new Map<string, number>(); for (let i = 0; i < 400; i++) { topUp(); g.update(1 / 4); if (i % 100 === 99) { moved = 0; for (const c of g.traffic.cars) { if (Math.abs((last.get(c.id) ?? 1e9) - c.x - c.z) > 1) moved++; last.set(c.id, c.x + c.z); expect(Number.isFinite(c.x)).toBe(true); } expect(moved).toBeGreaterThan(5); } } });
  it('นั่งแท็กซี่ถึงหน้าประตู', () => { g.exitPlace(); const q = g.world.byId.get('mall')!; g.traffic.startRide('taxi', 'mall', 100); finish(); expect(g.traffic.ride).toBeTruthy(); for (let i = 0; i < 1200 && g.traffic.ride; i++) { topUp(); g.update(0.1); } expect(g.traffic.ride).toBeNull(); expect(Math.hypot(g.s.player.x - q.door[0], g.s.player.z - q.door[1])).toBeLessThan(3); });
  it('ส่งของครบเที่ยว', () => { g.exitPlace(); g.missions.rollGigs(); g.s.time = 600; g.missions.rollGigs(); const o = g.s.gigOffers[0]; g.missions.takeGig(o.id); const p = g.s.player; [p.x, p.z] = g.world.byId.get(o.from)!.door; g.update(0.1); expect(g.s.gig!.picked).toBe(true); [p.x, p.z] = g.world.byId.get(o.to)!.door; g.update(0.1); expect(g.s.gig).toBeNull(); expect(g.s.stats.gigs).toBe(1); });
  it('ขับรถ ชนกำแพงแล้วหยุด และแข่งจบได้', () => { g.s.player.money = 1e6; g.vehicles.buy('sport', '#f00'); g.exitPlace(); expect(g.vehicles.startRace('rookie')).toBe(true); const V = g.vehicles; g.traffic.cars = []; for (let i = 0; i < 9000 && V.race; i++) { const c = V.driving!, q = V.race.pts[V.race.i], want = Math.atan2(q[0] - c.x, q[1] - c.z); let d = want - c.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; topUp(); g.input = { gas: Math.abs(d) > 0.5 && V.v > 9 ? -1 : 1, steer: Math.max(-1, Math.min(1, -d * 3)), brake: false }; g.traffic.cars = []; g.update(1 / 60); } expect(g.s.stats.racewins).toBe(1); });
});
describe('เหตุการณ์และเซฟ', () => {
  it('ทุกเหตุการณ์และทุกตัวเลือกทำงาน', () => { g.s.player.money = 1e5; for (const id of ['mint', 'ake', 'ploy']) { g.rels.meet(id, 60); g.rels.get(id).r = 60; g.npc(id).act.type = 'home'; } g.rels.get('mint').dating = true; g.s.player.skills.logic = 5; for (const e of EVENTS) for (let i = 0; i < e.choices.length; i++) { pickIdx = i; if (e.who === 'dating') g.rels.get('mint').last = -9999; if (e.who === 'pair') { g.s.player.place = 'cafe'; for (const id of ['ake', 'ploy']) { g.npc(id).place = 'cafe'; g.npc(id).travel = null; } } for (const id of ['mint', 'ake', 'ploy']) { const r = g.rels.get(id); r.f = 60; r.r = 60; g.npc(id).act.type = 'home'; } g.rels.get('mint').dating = true; const n = dialogs.length; g.missions.fireRandom(e.id); expect(dialogs.length, e.id).toBeGreaterThan(n); } });
  it('เซฟแล้วโหลดได้เหมือนเดิม', () => { run(300); const code = g.save.export(), money = g.s.player.money, t = g.s.time; const h = new Game(); expect(h.save.import(code)).toBe(true); expect(h.s.time).toBe(t); expect(h.s.player.money).toBe(money); expect(h.s.npcs.length).toBe(g.s.npcs.length); for (let i = 0; i < 100; i++) h.update(1); expect(h.s.time).toBeGreaterThan(t); });
  it('รหัสเซฟเสียไม่ทำให้พัง', () => { expect(g.save.import('ไม่ใช่เซฟ')).toBe(false); });
});
describe('เพิ่มเติม: ส่งของ ตกปลา รับเลี้ยง', () => {
  const mk = () => { const g = new Game(); g.create({ name: 'ทดสอบ', gender: 'f', age: 25, look: defaultLook('f'), traits: ['kind'], goal: 'free' }); g.s.player.money = 200000; return g; };
  it('สั่งเฟอร์นิเจอร์แล้วหักเงินและวางในบ้านจริง', () => { const g = mk(), p = g.s.player, n = g.furnOf(p.home).length, m = p.money, id = Object.keys(OBJS).find(k => OBJS[k].price && !OBJS[k].name.includes('ตู้') && OBJS[k].size[0] <= 1)!; g.eco.deliver(id); expect(p.money).toBeLessThan(m); expect(g.furnOf(p.home).length).toBe(n + 1); });
  it('ปลาคุณภาพสูงเข้ากระเป๋า', () => { const g = mk(), c = () => Object.values(g.s.player.inv).reduce((a, b) => a + b, 0), a = c(); g.eco.landFish(1); expect(c()).toBeGreaterThan(a); });
  it('รับเลี้ยงเด็กเพิ่มสมาชิกครอบครัวและเก็บเงิน', () => { const g = mk(), n = g.s.npcs.length, miss = g.eco.adoptMissing(); if (miss.length) { g.eco.adopt('ต้นกล้า', 'm'); expect(g.s.npcs.length).toBe(n); } else { g.eco.adopt('ต้นกล้า', 'm'); expect(g.s.npcs.length).toBe(n + 1); } });
});
