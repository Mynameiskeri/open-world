import { blocksBath } from '../core/bath';
import { BUSINESSES, CARS, INTERIORS, ITEMS, OBJS, RECIPES, STOCKS } from '../core/content';
import type { Game } from '../core/Game';
import type { Dict } from '../core/types';
import { baht, chance, clamp, irand, rand } from '../core/util';

export class EconomyManager {
  constructor(private g: Game) { g.bus.on('day', d => this.daily(d)); g.bus.on('minute10', () => this.later()); }
  private get p() { return this.g.s.player; }
  price(v: number) { return Math.round(v * (this.g.has('frugal') ? 0.9 : 1) * (this.p.rep > 70 ? 0.95 : this.p.rep < 12 ? 1.1 : 1)); }
  private log(text: string, amt: number) { const l = this.g.s.ledger; l.unshift({ t: this.g.s.time, text, amt }); l.length = Math.min(l.length, 40); this.g.bus.emit('money', amt); }
  spend(v: number, why: string, force = false) { if (!force && this.p.money < v) { this.g.bus.emit('toast', { text: `เงินไม่พอ ต้องใช้ ${baht(v)}`, icon: 'wallet', tone: 'bad' }); return false; } this.p.money -= v; this.g.stat('spent', v); this.log(why, -v); return true; }
  earn(v: number, why: string) { this.p.money += v; if (v > 0) this.g.stat('earned', v); this.log(why, v); this.g.bus.emit('sfx', 'cash'); }
  give(id: string, n = 1) { this.p.inv[id] = (this.p.inv[id] ?? 0) + n; }
  take(id: string, n = 1) { const v = (this.p.inv[id] ?? 0) - n; if (v < 0) return false; if (v) this.p.inv[id] = v; else delete this.p.inv[id]; return true; }

  // ── ร้านค้า ──
  stock(shop: string) { return shop === 'goods' ? Object.keys(ITEMS).filter(k => ITEMS[k].goods) : Object.keys(ITEMS).filter(k => ITEMS[k].shops?.includes(shop)); }
  buyPrice(id: string) { return ITEMS[id].goods ? this.g.s.market.goods[id].buy : this.price(ITEMS[id].price); }
  sellPrice(id: string) { const i = ITEMS[id]; if (i.goods) return this.g.s.market.goods[id].sell; if (i.fish) return Math.round(i.sell! * (1 + (this.p.skills.business ?? 0) * 0.02)); return Math.round(i.price * 0.45); }
  buy(id: string, n = 1) { if (!this.spend(this.buyPrice(id) * n, 'ซื้อ' + ITEMS[id].name)) return false; this.give(id, n); this.g.stat('bought', n); this.g.bus.emit('sfx', 'buy'); return true; }
  sell(id: string, n = 1) { const v = this.sellPrice(id) * n; if (!this.take(id, n)) return false; this.earn(v, 'ขาย' + ITEMS[id].name); if (ITEMS[id].goods) this.g.chars.gain('business', v / 60); this.g.stat('sold', n); return true; }
  edible() { return Object.keys(this.p.inv).filter(k => ITEMS[k]?.eat); }
  eat(id: string) { if (!this.take(id)) return; const e = ITEMS[id].eat!; this.g.actions.runSeated({ id: 'eat', label: 'กิน' + ITEMS[id].name, icon: 'utensils', anim: 'eat', mins: 8, need: this.foodNeed(e), onDone: f => { if (f) this.g.stat('act:eat'); } }); }
  foodNeed(e: Dict) { return this.g.has('foodie') ? { ...e, fun: (e.fun ?? 0) * 1.4 + 3 } : e; }
  meal(name: string, cost: number, need: Dict, mins: number) { if (!this.spend(this.price(cost), name)) return false; this.g.actions.runSeated({ id: 'eat', label: 'กิน' + name, icon: 'utensils', anim: 'eat', mins, need: { ...this.foodNeed(need), social: 3 }, onDone: f => { if (f) this.g.stat('act:eat'); } }); return true; }
  cookable() { return RECIPES.filter(r => this.g.chars.level('cooking') >= r.skill && Object.entries(r.ing).every(([k, n]) => (this.p.inv[k] ?? 0) >= n)); }
  /** quality 0–1 มาจากมินิเกมจังหวะ */
  cook(rid: string, quality: number) {
    const r = RECIPES.find(x => x.id === rid)!; for (const k in r.ing) if (!this.take(k, r.ing[k])) return;
    const lv = this.p.skills.cooking ?? 0, q = clamp(quality * 0.7 + lv * 0.05, 0, 1.2);
    this.g.actions.run({ id: 'cook', label: 'ทำ' + r.name, icon: 'cooking-pot', anim: 'cook', mins: 22, skill: ['cooking', 26 + r.skill * 14 + quality * 20], ff: 2, onDone: full => { if (!full) return; this.g.stat('act:cook');
      if (q < 0.25) { this.g.needs.add({ hunger: r.hunger * 0.35, stress: 6 }); this.g.bus.emit('toast', { text: `${r.name}ไหม้ไปครึ่งกระทะ กินได้แค่บางส่วน`, icon: 'flame', tone: 'bad' }); return; }
      this.g.actions.runSeated({ id: 'eat', label: 'กิน' + r.name, icon: 'utensils', anim: 'eat', mins: 12, need: this.foodNeed({ hunger: r.hunger * (0.8 + q * 0.35), fun: r.fun * (0.5 + q), stress: r.stress ?? 0 }), onDone: () => { this.g.stat('act:eat'); if (q > 0.85) this.g.bus.emit('toast', { text: `${r.name}จานนี้อร่อยระดับเปิดร้านได้`, icon: 'chef-hat', tone: 'good' }); for (const n of this.g.npcs.near()) this.g.rels.change(n.id, 5, 0); } }); } });
  }
  // ── ที่อยู่อาศัย ──
  get homes() { return this.g.world.places.filter(p => p.home); }
  rentHome(id: string) { const h = this.g.world.byId.get(id)!, dep = this.price(h.home!.rent * 2); if (!this.spend(dep, 'มัดจำ ' + h.name)) return false; this.moveTo(id); return true; }
  buyHome(id: string) { const h = this.g.world.byId.get(id)!; if (this.p.owned.includes(id) || !this.spend(this.price(h.home!.price), 'ซื้อ ' + h.name)) return false; this.p.owned.push(id); this.g.stat('homesbought'); this.g.bus.emit('toast', { text: `${h.name} เป็นของคุณแล้ว`, icon: 'key-round', tone: 'good' }); this.g.news(`${this.p.name} ซื้อ${h.name}`); this.g.missions.check(); return true; }
  sellHome(id: string) { const h = this.g.world.byId.get(id)!, i = this.p.owned.indexOf(id); if (i < 0) return; this.p.owned.splice(i, 1); this.earn(Math.round(h.home!.price * 0.85), 'ขาย ' + h.name); }
  moveTo(id: string) { const old = this.p.home; this.p.home = id; this.g.furnOf(id); this.g.bus.emit('home', id); for (const n of this.g.s.npcs) if (n.home === old) n.home = id; this.g.bus.emit('toast', { text: 'ย้ายเข้า ' + this.g.world.byId.get(id)!.name, icon: 'house', tone: 'good' }); if (this.p.place === old) this.g.enterPlace(id, true); this.g.missions.check(); }
  buyFurn(id: string) { const o = OBJS[id]; if (!this.spend(this.price(o.price!), 'ซื้อ' + o.name)) return false; this.g.stat('furnbought'); return true; }
  refundFurn(id: string) { this.earn(Math.round((OBJS[id].price ?? 0) * 0.5), 'ขาย' + OBJS[id].name); }
  /** สั่งจากร้าน ลด 15% ส่งถึงบ้านและหาที่วางให้เอง */
  deliver(id: string) {
    const o = OBJS[id], home = this.p.home, spot = this.freeSpot(home, id); if (!spot) { this.g.bus.emit('toast', { text: 'บ้านเต็มแล้ว ขายหรือย้ายของเดิมก่อน', icon: 'house', tone: 'bad' }); return false; }
    if (!this.spend(this.price(o.price! * 0.85), 'สั่ง' + o.name)) return false; this.g.furnOf(home).push({ id, ...spot }); this.g.stat('furnbought'); this.g.bus.emit('furniture', undefined); this.g.bus.emit('toast', { text: `${o.name}ส่งถึงบ้านแล้ว`, icon: 'truck', tone: 'good' }); return true;
  }
  freeSpot(home: string, id: string): { x: number; z: number; r: number } | null {
    const I = INTERIORS[this.g.world.byId.get(home)!.tpl!], S = (t: string, r: number) => { const [w, d] = OBJS[t].size, q = r % 180 !== 0; return q ? [d, w] : [w, d]; }, all = this.g.furnOf(home);
    const fits = (x: number, z: number, r: number) => { const [w, d] = S(id, r); if (Math.abs(x) + w / 2 > I.w / 2 || Math.abs(z) + d / 2 > I.d / 2 || (Math.abs(x) < w / 2 + 0.8 && z + d / 2 > I.d / 2 - 1.6)) return false; if (OBJS[id].solid !== false && blocksBath(I, x, z, w, d)) return false; return all.every(f => { if (OBJS[f.id].solid === false && OBJS[id].solid !== false) return true; const [a, b] = S(f.id, f.r); return Math.abs(f.x - x) >= (a + w) / 2 + 0.05 || Math.abs(f.z - z) >= (b + d) / 2 + 0.25; }); };
    const [w, d] = OBJS[id].size; for (let x = -I.w / 2 + w / 2; x <= I.w / 2 - w / 2; x += 0.2) if (fits(x, -I.d / 2 + d / 2, 0)) return { x, z: -I.d / 2 + d / 2, r: 0 };
    for (const r of [90, 270]) for (let z = -I.d / 2 + w / 2; z <= I.d / 2 - w / 2; z += 0.2) { const x = (r === 90 ? -1 : 1) * (I.w / 2 - d / 2); if (fits(x, z, r)) return { x, z, r }; }
    for (let z = -I.d / 2 + d / 2; z < I.d / 2; z += 0.3) for (let x = -I.w / 2 + w / 2; x < I.w / 2; x += 0.3) if (fits(x, z, 0)) return { x, z, r: 0 }; return null;
  }
  /** ผลจากมินิเกมตกปลา quality 0–1 */
  landFish(quality: number) {
    const lv = this.p.skills.fishing ?? 0, r = quality * 0.6 + lv * 0.05 + (this.p.inv.rod_pro ? 0.12 : 0) + rand(0.3), id = r > 1.05 ? 'fish_big' : r > 0.62 ? 'fish_mid' : 'fish_small'; this.give(id); this.g.stat('fish'); this.g.chars.gain('fishing', 22 + quality * 26); this.g.needs.add({ fun: 10, stress: -8 });
    this.g.bus.emit('toast', { text: `ได้${ITEMS[id].name}! ขายได้ ฿${this.sellPrice(id)}`, icon: 'fish', tone: 'good' }); this.g.bus.emit('sfx', 'win'); this.g.missions.check(); return id;
  }
  /** เงื่อนไขรับบุตรบุญธรรมที่ยังขาด */
  adoptMissing() { const o: string[] = []; if (this.p.home === 'home_room') o.push('บ้านที่ใหญ่กว่าห้องเช่า'); if (this.p.rep < 35) o.push('ชื่อเสียงดี 35 ขึ้นไป'); if (this.p.money < 8000) o.push('เงิน ฿8,000'); if (this.g.npcs.kids().length >= 3) o.push('มีลูกในบ้านไม่เกินสามคน'); return o; }
  adopt(name: string, g: 'm' | 'f') { if (this.adoptMissing().length || !this.spend(8000, 'ค่าธรรมเนียมรับบุตรบุญธรรม')) return false; this.g.npcs.adopt(name, g); this.g.needs.add({ happy: 20 }); return true; }
  donate(v: number) { if (!this.spend(v, 'บริจาคให้เมือง')) return; this.p.rep = clamp(this.p.rep + v / 400); this.g.needs.add({ happy: 3 }); this.g.bus.emit('toast', { text: 'ขอบคุณที่ช่วยเมือง ชื่อเสียงดีขึ้น', icon: 'hand-heart', tone: 'good' }); }
  /** ความหรูของบ้านปัจจุบันจากราคาเฟอร์นิเจอร์ */
  homeScore() { return this.g.furnOf(this.p.home).reduce((a, f) => a + (OBJS[f.id].price ?? 0), 0); }
  // ── หุ้น สินเชื่อ ธุรกิจ ──
  stockPrice(k: string) { const h = this.g.s.market.stocks[k]; return h[h.length - 1]; }
  trade(k: string, n: number) { const pr = this.stockPrice(k), have = this.p.stocks[k] ?? 0; if (n > 0) { if (!this.spend(Math.round(pr * n), `ซื้อหุ้น ${k}`)) return; } else { n = -Math.min(have, -n); if (!n) return; this.earn(Math.round(pr * -n), `ขายหุ้น ${k}`); } this.p.stocks[k] = have + n; if (!this.p.stocks[k]) delete this.p.stocks[k]; this.g.chars.gain('business', 4); this.g.stat('trades'); }
  get creditLine() { return Math.max(0, Math.round((8000 + (this.p.job ? this.g.career.level()!.pay * 25 : 0) + this.p.rep * 300) / 1000) * 1000 - this.p.loan); }
  borrow(v: number) { v = Math.min(v, this.creditLine); if (v <= 0) return; this.p.loan += v; this.p.money += v; this.log('กู้เงิน', v); }
  repay(v: number) { v = Math.min(v, this.p.loan, this.p.money); if (v <= 0) return; this.p.loan -= v; this.spend(v, 'คืนเงินกู้'); }
  startBiz(id: string) { const b = BUSINESSES[id]; if (this.p.biz[id] || !this.spend(this.price(b.price), 'เปิด' + b.name)) return false; this.p.biz[id] = { level: 1, price: 2, ads: 0, boost: 0, hist: [] }; this.g.stat('bizstarted'); this.g.news(`${this.p.name} เปิดกิจการ ${b.name}`); this.g.missions.check(); return true; }
  upgradeCost(id: string) { return this.price(BUSINESSES[id].price * 0.45 * this.p.biz[id].level); }
  upgradeBiz(id: string) { const b = this.p.biz[id]; if (b.level >= 5 || !this.spend(this.upgradeCost(id), 'ขยาย' + BUSINESSES[id].name)) return; b.level++; }
  adsBiz(id: string) { const c = this.price(BUSINESSES[id].base * 1.1); if (this.spend(c, 'โฆษณา' + BUSINESSES[id].name)) this.p.biz[id].ads = 3; }
  sellBiz(id: string) { const b = this.p.biz[id]; delete this.p.biz[id]; this.earn(Math.round(BUSINESSES[id].price * (0.6 + b.level * 0.1)), 'ขายกิจการ ' + BUSINESSES[id].name); }
  /** ลงแรงที่ร้านตัวเอง */
  workOwn(id: string) { const b = this.p.biz[id]; this.g.actions.run({ id: 'ownbiz', label: 'ดูแล' + BUSINESSES[id].name, icon: 'store', anim: 'talk', mins: 120, ff: 10, need: { stress: 8, energy: -8, social: 14 }, skill: ['business', 70], onDone: f => { if (f) { b.boost = Math.min(3, b.boost + 1); this.g.bus.emit('toast', { text: 'พนักงานคึกคัก ยอดขายวันนี้จะดีขึ้น', icon: 'store', tone: 'good' }); } } }); }
  bizRevenue(id: string, noise = 1) {
    const b = this.p.biz[id], d = BUSINESSES[id], w = this.g.s.weather.kind, dow = this.g.time.dow; let v = d.base * (0.75 + b.level * 0.35) * (0.7 + this.p.rep / 150 + this.p.fame / 200) * (1 + (this.p.skills.business ?? 0) * 0.04);
    if (d.food) v *= 0.8 + (this.p.skills.cooking ?? 0) * 0.05; v *= [0, 0.85, 1, this.p.rep > 55 ? 1.25 : 0.8][b.price]; if (b.ads > 0) v *= 1.35; v *= 1 + b.boost * 0.15;
    if (id === 'coffee') v *= w === 'clear' ? 1.25 : w === 'rain' || w === 'storm' ? 0.4 : 1; if (dow === 0 || dow === 6) v *= 1.2; return Math.round(v * noise);
  }
  bizCost(id: string) { return Math.round(BUSINESSES[id].base * (0.32 + this.p.biz[id].level * 0.14)); }
  get networth() { const p = this.p; let v = p.money - p.loan; for (const h of p.owned) v += this.g.world.byId.get(h)!.home!.price; for (const k in p.stocks) v += p.stocks[k] * this.stockPrice(k); for (const k in p.biz) v += BUSINESSES[k].price; for (const c of p.cars) v += CARS[c.model].price * 0.6; return Math.round(v); }

  // ── รอบวัน ──
  private daily(day: number) {
    const s = this.g.s, p = this.p;
    for (const k in STOCKS) { const h = s.market.stocks[k]; h.push(Math.max(1, +(h[h.length - 1] * (1 + STOCKS[k].drift + rand(-1, 1) * STOCKS[k].vol + (chance(0.04) ? rand(-0.25, 0.3) : 0))).toFixed(2))); if (h.length > 30) h.shift(); }
    this.rollGoods(); let sum = 0; const lines: string[] = [];
    for (const k in p.biz) { const r = this.bizRevenue(k, rand(0.8, 1.2)) - this.bizCost(k); p.biz[k].hist.push(r); if (p.biz[k].hist.length > 14) p.biz[k].hist.shift(); p.biz[k].ads = Math.max(0, p.biz[k].ads - 1); p.biz[k].boost = Math.max(0, p.biz[k].boost - 1); sum += r; lines.push(`${BUSINESSES[k].name} ${r >= 0 ? '+' : ''}${r}`); }
    for (const h of p.owned) if (h !== p.home) { const v = Math.round(this.g.world.byId.get(h)!.home!.rent * 0.8); sum += v; lines.push('ค่าเช่ารับ +' + v); }
    if (sum) { if (sum > 0) this.earn(sum, 'รายได้กิจการ'); else this.spend(-sum, 'ขาดทุนกิจการ', true); this.g.bus.emit('toast', { text: 'สรุปรายวัน: ' + lines.join(' · '), icon: 'store', tone: sum > 0 ? 'good' : 'bad' }); }
    if (p.fame > 0) p.fame = clamp(p.fame - 0.4);
    if (day >= s.bills.next) this.issueBills(day);
  }
  rollGoods() { const g = this.g.s.market.goods; for (const k in ITEMS) if (ITEMS[k].goods) { const b = ITEMS[k].price, v = ITEMS[k].vol!; const buy = Math.round(b * rand(1 - v, 1 + v * 0.6)); g[k] = { buy, sell: Math.round(b * rand(1 - v * 0.7, 1 + v)) }; } }
  private issueBills(day: number) {
    const s = this.g.s, p = this.p, own = p.owned.includes(p.home), h = this.g.world.byId.get(p.home)!.home!;
    s.bills.next = day + 3; if (s.bills.overdue >= 2 && !own && p.home !== 'home_room') { this.moveTo('home_room'); this.g.msg('เจ้าของบ้าน', 'ค้างค่าเช่านานเกินไป ขอคืนห้องนะ ย้ายกลับห้องเช่าลุงชัยแล้ว'); }
    if (this.due > 0) { s.bills.overdue++; p.rep = clamp(p.rep - 3); }
    s.bills.rent += own ? 0 : h.rent * 3; s.bills.util += Math.round(90 + h.rent * 0.18 + p.cars.length * 40); s.bills.loan += Math.round(p.loan * 0.03);
    this.g.msg('ธนาคารสยามรุ่งเรือง', `บิลรอบใหม่มาแล้ว ยอดรวม ${baht(this.due)} จ่ายได้ในแอปธนาคารหรือตู้เอทีเอ็ม`); this.g.bus.emit('toast', { text: `บิลมาแล้ว ${baht(this.due)}`, icon: 'receipt-text' });
  }
  get due() { const b = this.g.s.bills; return b.rent + b.util + b.loan; }
  payBills() { const b = this.g.s.bills, d = this.due; if (!d) { this.g.bus.emit('toast', { text: 'ไม่มีบิลค้าง', icon: 'receipt-text' }); return; } if (!this.spend(d, 'จ่ายบิล')) return; b.rent = b.util = b.loan = b.overdue = 0; this.p.rep = clamp(this.p.rep + 1); this.g.bus.emit('toast', { text: 'จ่ายบิลครบแล้ว', icon: 'receipt-text', tone: 'good' }); }
  private later() { const s = this.g.s; for (const l of s.later.filter(l => s.time > l.t)) { s.later.splice(s.later.indexOf(l), 1); if (chance(l.p)) { this.earn(l.money, 'ได้เงินคืน'); this.g.msg(this.g.npcs.name(l.npc), l.ok); } else { this.g.rels.change(l.npc, l.norel, 0, 'ยืมเงินแล้วไม่คืน'); this.g.msg('ข่าวจากเพื่อน', l.no); } } }
  static freshMarket() { const stocks: Dict<number[]> = {}; for (const k in STOCKS) { const h = [STOCKS[k].start]; for (let i = 0; i < 14; i++) h.push(+(h[i] * (1 + STOCKS[k].drift + rand(-1, 1) * STOCKS[k].vol)).toFixed(2)); stocks[k] = h; } return { stocks, goods: {} }; }
  static furnDefault(tpl: string) { return INTERIORS[tpl].objects.map(([id, x, z, r]) => ({ id, x, z, r })); }
  static lotto() { return irand(1, 6); }
}
