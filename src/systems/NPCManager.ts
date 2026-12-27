/** ชีวิตของชาวเมือง: ตารางงาน ความต้องการ การตัดสินใจ การเดินทาง และความสัมพันธ์ระหว่างกันเอง */
import { NPCS, TRAITS } from '../core/content';
import type { Game } from '../core/Game';
import type { Look, Npc } from '../core/types';
import { angDiff, chance, clamp, dist, pick, rand, seeded, short } from '../core/util';
import { ACCS, BOTTOMS, CLOTH_COLORS, defaultLook, EYES, HAIR_COLORS, SKINS } from './CharacterManager';

interface Leisure { act: string; label: string; need: Partial<Record<keyof Npc['needs'], number>>; tags: string[]; w: number; mins: [number, number]; hours?: [number, number]; dry?: boolean; adult?: boolean }
const LEISURE: Record<string, Leisure> = {
  cafe: { act: 'eat', label: 'นั่งจิบกาแฟ', need: { hunger: 25, social: 20, energy: 8 }, tags: ['coffee', 'books'], w: 1, mins: [40, 80] }, noodle: { act: 'eat', label: 'กินก๋วยเตี๋ยว', need: { hunger: 70 }, tags: ['food'], w: 1.1, mins: [30, 50] },
  restaurant: { act: 'eat', label: 'กินข้าวนอกบ้าน', need: { hunger: 80, social: 20, fun: 10 }, tags: ['food', 'money'], w: 0.8, mins: [50, 90] }, gym: { act: 'exercise', label: 'ออกกำลังกาย', need: { fun: 22, hygiene: -20 }, tags: ['fitness'], w: 0.7, mins: [50, 90] },
  market: { act: 'shop', label: 'จ่ายตลาด', need: { hunger: 20, fun: 6 }, tags: ['food', 'nature'], w: 0.6, mins: [30, 50] }, store: { act: 'shop', label: 'ซื้อของชำ', need: { hunger: 28 }, tags: [], w: 0.5, mins: [15, 25] }, mall: { act: 'shop', label: 'เดินห้าง', need: { fun: 35, social: 12, hunger: 15 }, tags: ['fashion', 'tech', 'money'], w: 1, mins: [50, 110] },
  fashion: { act: 'shop', label: 'ลองเสื้อผ้า', need: { fun: 25 }, tags: ['fashion'], w: 0.5, mins: [25, 50] }, library: { act: 'read', label: 'อ่านหนังสือ', need: { fun: 24 }, tags: ['books', 'tech', 'art'], w: 0.6, mins: [60, 120] }, arcade: { act: 'play', label: 'เล่นเกมตู้', need: { fun: 40 }, tags: ['games', 'tech'], w: 0.6, mins: [50, 100] },
  cinema: { act: 'watch', label: 'ดูหนัง', need: { fun: 55 }, tags: ['movies', 'art'], w: 0.7, mins: [100, 130] }, bar: { act: 'drink', label: 'ดื่มที่บาร์', need: { fun: 36, social: 40 }, tags: ['nightlife', 'music'], w: 0.9, mins: [70, 130], adult: true }, club: { act: 'dance', label: 'เต้นอยู่ในคลับ', need: { fun: 60, social: 40, energy: -10 }, tags: ['nightlife', 'music', 'fashion'], w: 0.9, mins: [80, 150], adult: true },
  beachbar: { act: 'drink', label: 'นั่งชิลบาร์ริมน้ำ', need: { fun: 32, social: 34, hunger: 20 }, tags: ['beach', 'music'], w: 0.8, mins: [60, 110], adult: true }, nightmarket: { act: 'eat', label: 'เดินตลาดนัด', need: { hunger: 60, fun: 30, social: 18 }, tags: ['food', 'fashion', 'music'], w: 1.2, mins: [50, 100] },
  park: { act: 'relax', label: 'พักผ่อนในสวน', need: { fun: 28, social: 16 }, tags: ['nature', 'fitness', 'books'], w: 1, mins: [40, 90], hours: [5.5, 21], dry: true }, beach: { act: 'relax', label: 'เดินเล่นริมน้ำ', need: { fun: 40, social: 16 }, tags: ['beach', 'fishing', 'nature'], w: 1, mins: [60, 130], hours: [6, 19], dry: true },
  community: { act: 'relax', label: 'ร่วมกิจกรรมชุมชน', need: { social: 40, fun: 14 }, tags: ['nature', 'art'], w: 0.4, mins: [50, 90] },
};
const WALK = 2.3;
export class NPCManager {
  private map = new Map<string, Npc>(); private acc = 0; private socAcc = 0;
  constructor(private g: Game) { g.bus.on('load', () => this.reindex()); g.bus.on('day', () => this.birthdays()); }
  reindex() { this.map.clear(); for (const n of this.g.s.npcs) this.map.set(n.id, n); }
  get(id: string) { return this.map.get(id); }
  name(id: string) { return this.map.get(id)?.name ?? id; }
  kids() { return this.g.s.npcs.filter(n => n.kid && n.home === this.g.s.player.home); }

  static create(homes: string[], alt: (type: string, i: number) => string | undefined = () => undefined): Npc[] {
    const rng = seeded(2024), P = <T,>(a: T[]) => a[Math.floor(rng() * a.length)], traitIds = Object.keys(TRAITS), likeIds = ['coffee', 'music', 'cars', 'beach', 'books', 'food', 'fashion', 'fitness', 'nightlife', 'art', 'nature', 'tech', 'money', 'movies', 'fishing', 'games'], out: Npc[] = [];
    const add = (o: Partial<Npc> & { id: string; name: string; g: 'm' | 'f'; look: Look }) => out.push({ age: 28, bio: '', job: null, home: homes[Math.floor(out.length / 1.7) % homes.length], traits: [], likes: [], dislikes: [], needs: { hunger: 60 + rng() * 35, energy: 85 + rng() * 15, social: 50 + rng() * 40, fun: 45 + rng() * 40, hygiene: 80 }, mood: 60, carC: P(CLOTH_COLORS), place: null, x: 0, z: 0, yaw: 0, act: { type: 'home', label: 'อยู่บ้าน', until: 0 }, travel: null, lastWork: -1, ...o });
    for (const d of NPCS.named) add({ id: d.id, name: d.name, g: d.g, age: d.age, bio: d.bio, traits: d.traits, likes: d.likes, dislikes: d.dislikes, job: { title: d.job[0], place: d.job[1], start: d.job[2], end: d.job[3], days: d.job[4] }, look: { ...defaultLook(d.g), skin: P(SKINS.slice(0, 5)), shoeC: P(['#f4efe4', '#22262b', '#8c6a4f']), ...d.look } });
    const G = NPCS.gen; let fi = 0, mi = 0;
    const FREE = ['นักศึกษาฝึกงานที่ว่างเป็นช่วง ๆ ชอบสำรวจเมือง', 'เกษียณแล้ว ใช้เวลาทั้งวันกับเพื่อนและสวน', 'ฟรีแลนซ์ ทำงานจากร้านกาแฟไหนก็ได้', 'นักท่องเที่ยวที่ตั้งใจอยู่แค่สัปดาห์เดียวแต่ไม่ได้กลับ'];
    const branch = (j: any[], i: number) => { const ty = j[1], id = alt(ty, i); return [j[0], id ?? j[1], ...j.slice(2)]; }; const all = [...G.jobs, ...[1, 2, 3].flatMap(k => G.jobs.map((j: any[]) => branch(j, k))), ...Array(44).fill(null)] as (any[] | null)[]; all.forEach((j, i) => {
      const g = i % 2 ? 'm' : 'f', first = g === 'f' ? G.f[fi++ % G.f.length] : G.m[mi++ % G.m.length], tr = [P(traitIds)]; while (tr.length < 2) { const t = P(traitIds); if (!tr.includes(t) && TRAITS[tr[0]].opp !== t) tr.push(t); }
      const lk: string[] = []; while (lk.length < 5) { const l = P(likeIds); if (!lk.includes(l)) lk.push(l); }
      const hair = g === 'f' ? P(['bob', 'long', 'pony', 'bun', 'curly', 'short']) : P(['short', 'side', 'undercut', 'messy', 'curly']);
      add({ id: 'g' + i, name: (() => { for (let k = 0; ; k++) { const nm = `${first} ${G.last[(i * 7 + Math.floor(i / 22) * 4 + k) % G.last.length]}`; if (k > G.last.length || !out.some(n => n.name === nm)) return nm; } })(), g, age: j ? 20 + Math.floor(rng() * 38) : [20 + (i % 4), 63 + (i % 11), 27 + (i % 13), 30 + (i % 20)][i % 4], bio: j ? G.bios[i % G.bios.length] : FREE[i % 4], traits: tr, likes: lk.slice(0, 3), dislikes: lk.slice(3), job: j && { title: j[0], place: j[1], start: j[2], end: j[3], days: j[4] },
        look: { ...defaultLook(g), hair, hairC: P(HAIR_COLORS.slice(0, 5)), skin: P(SKINS), top: P(g === 'f' ? ['tee', 'shirt', 'tank', 'hoodie', 'dress'] : ['tee', 'shirt', 'hoodie', 'jacket', 'tank']), topC: P(CLOTH_COLORS), bottom: P(g === 'f' ? Object.keys(BOTTOMS) : ['pants', 'shorts']), botC: P(CLOTH_COLORS), acc: P(Object.keys(ACCS)), eyeC: P(EYES), height: 0.93 + rng() * 0.13, build: 0.9 + rng() * 0.3, faceW: 0.94 + rng() * 0.12, eye: 0.9 + rng() * 0.25, nose: 0.8 + rng() * 0.5 } });
    });
    return out;
  }
  /** วางทุกคนตามกิจกรรมที่ควรทำ ณ เวลาเริ่มเกม */
  settle() { for (const n of this.g.s.npcs) { n.place = n.home; const s = this.shift(n, 0); if (s) this.arrive(n, n.job!.place, { type: 'work', label: 'ทำงาน', until: s }); else if (this.g.time.hour < 6) this.arrive(n, n.home, { type: 'sleep', label: 'หลับอยู่', until: this.g.s.time + rand(20, 90) }); else this.arrive(n, n.home, { type: 'home', label: 'อยู่บ้าน', until: this.g.s.time + rand(5, 60) }); } }

  playerAt(place: string) { const p = this.g.s.player; if (p.place) return p.place === place; const q = this.g.world.byId.get(place)!; if (!q.outdoor) return false; const a = q.area!; return p.x > a[0] - 6 && p.x < a[2] + 6 && p.z > a[1] - 6 && p.z < a[3] + 8; }
  /** NPC ที่อยู่ใกล้ผู้เล่นพอจะเห็นหรือคุยด้วย */
  near(r = 14): Npc[] { const p = this.g.s.player; return this.g.s.npcs.filter(n => p.place ? n.place === p.place && !n.travel : (!n.place || this.g.world.byId.get(n.place)!.outdoor) && n.travel?.mode !== 'car' && dist(n.x, n.z, p.x, p.z) < r); }
  /** คืนเวลาเลิกกะแบบสัมบูรณ์ หาก ณ เวลานี้ควรอยู่ที่ทำงาน */
  shift(n: Npc, lead: number): number | null {
    const j = n.job; if (!j) return null; const t = this.g.s.time, D = Math.floor(t / 1440);
    for (const off of [0, 1]) { const d = D - off, h = (t - d * 1440) / 60; if (j.days.includes((d + 1) % 7) && h >= j.start - lead && h < j.end - 0.4) return d * 1440 + j.end * 60; } return null;
  }
  update(m: number) {
    this.acc += m; const slow = this.acc >= 5; const dm = this.acc; if (slow) this.acc = 0;
    for (const n of this.g.s.npcs) {
      if (n.travel) this.move(n, m);
      if (slow) { this.tickNeeds(n, dm); if (!n.travel && (this.g.s.time >= n.act.until || this.urgent(n))) this.decide(n); }
      if (!n.travel && n.place && this.g.world.byId.get(n.place)!.outdoor) this.stroll(n, m);
    }
    this.socAcc += m; if (this.socAcc > 20) { this.socAcc = 0; this.socialize(); }
  }
  private urgent(n: Npc) { return (n.act.type !== 'work' && n.act.type !== 'appt' && this.shift(n, 0.5) !== null && n.act.type !== 'lunch') || this.apptOf(n) !== null && n.act.type !== 'appt'; }
  private apptOf(n: Npc) { const t = this.g.s.time; return this.g.s.appts.find(a => a.npc === n.id && a.state === 'wait' && t > a.time - 45 && t < a.time + 60) ?? null; }
  private tickNeeds(n: Npc, m: number) {
    const h = m / 60, a = n.act.type, N = n.needs, z = a === 'sleep'; N.hunger = clamp(N.hunger - (z ? 2 : 5.5) * h); N.energy = clamp(N.energy + (z ? 13 : -4.6) * h); N.social = clamp(N.social - (z ? 0.5 : 3.4) * h); N.fun = clamp(N.fun - (z ? 0 : a === 'work' ? 6 : 3.6) * h); N.hygiene = clamp(N.hygiene - 3 * h);
    if (a === 'home') { N.hunger = clamp(N.hunger + 26 * h); N.hygiene = clamp(N.hygiene + 60 * h); N.fun = clamp(N.fun + 9 * h); } if (a === 'lunch') N.hunger = clamp(N.hunger + 70 * h);
    if (!n.travel && n.place && a !== 'work' && a !== 'sleep') { const L = LEISURE[this.g.world.byId.get(n.place)!.type]; if (L && a === L.act) for (const k in L.need) N[k as 'fun'] = clamp(N[k as 'fun'] + L.need[k as 'fun']! * m / 70); }
    n.mood = clamp(n.mood + ((N.hunger + N.energy * 1.2 + N.social + N.fun * 1.3) / 4.5 - n.mood) * 0.1 * Math.min(1, m / 5));
  }
  private decide(n: Npc) {
    const g = this.g, t = g.s.time, h = g.time.hour;
    const ap = this.apptOf(n); if (ap) return this.goTo(n, ap.place, { type: 'appt', label: 'รอคุณตามนัด', until: ap.time + 65 });
    if (n.kid) { const school = g.time.dow > 0 && g.time.dow < 6 && h >= 7.5 && h < 15; if (school) return this.goTo(n, 'community', { type: 'read', label: 'อยู่โรงเรียนชุมชน', until: t - (t % 1440) + 15 * 60 }); if (h >= 20.5 || h < 6.3) return this.goTo(n, n.home, { type: 'sleep', label: 'หลับอยู่', until: h < 7 ? t - (t % 1440) + 390 : t - (t % 1440) + 1440 + 390 }); if (h > 15 && h < 18 && !g.weather.wet && chance(0.4)) return this.goTo(n, g.world.near('park', n.x, n.z, false)!.id, { type: 'relax', label: 'วิ่งเล่นในสวน', until: t + 80 }); return this.goTo(n, n.home, { type: 'home', label: 'เล่นอยู่บ้าน', until: t + 60 }); }
    const end = this.shift(n, 0.7);
    if (end) { const D = g.time.day; if (n.act.type === 'work' && n.lastWork !== D && h > 11.5 && h < 13.6 && n.job!.start < 10) { n.lastWork = D; const near = ['noodle', 'cafe', 'market'].map(id => g.world.near(id, n.x, n.z, false)!).filter(p => p.id !== n.job!.place).sort((a, b) => dist(a.door[0], a.door[1], n.x, n.z) - dist(b.door[0], b.door[1], n.x, n.z)); return this.goTo(n, near[chance(0.7) ? 0 : 1].id, { type: 'lunch', label: 'พักกลางวัน', until: t + 60 }); }
      const until = h < 11.6 && n.job!.start < 10 ? Math.min(end, t - (t % 1440) + rand(700, 745)) : end; return this.goTo(n, n.job!.place, { type: 'work', label: 'ทำงาน', until: Math.max(until, t + 20) }); }
    const owl = n.traits.includes('nightowl') || (n.job?.end ?? 0) > 23, night = owl ? h > 3 && h < 9 : h >= 23 || h < 5.3;
    if (n.needs.energy < 20 || (night && n.needs.energy < 88)) return this.goTo(n, n.home, { type: 'sleep', label: 'หลับอยู่', until: t + clamp((100 - n.needs.energy) / 13 * 60, 60, 560) });
    if (n.act.type === 'sleep' || n.needs.hygiene < 30) return this.goTo(n, n.home, { type: 'home', label: 'อยู่บ้าน', until: t + rand(35, 80) });
    const f = g.s.festival; if (f && f.day === g.time.day && h > 15.5 && h < 23 && chance(0.75)) return this.goTo(n, f.place, { type: 'festival', label: 'เที่ยวงานเทศกาล', until: t + rand(70, 180) });
    const jobSoon = n.job && this.shift(n, 1.6) !== null; if (jobSoon) return this.goTo(n, n.home, { type: 'home', label: 'เตรียมตัวไปทำงาน', until: t + 30 });
    const weekend = g.time.dow === 0 || g.time.dow === 6, opts: { id: string; L: Leisure; s: number }[] = [];
    for (const id in LEISURE) { const L = LEISURE[id], p = g.world.near(id, n.x, n.z, false, q => chance(0.8)); if (!p) continue; if (!g.world.isOpen(p) || !g.world.isOpen(p, t + 50)) continue; if (L.hours && (h < L.hours[0] || h > L.hours[1])) continue; if (L.dry && g.weather.wet) continue;
      let s = 0; for (const k in L.need) { const lack = (100 - n.needs[k as 'fun']) / 100; s += Math.max(0, L.need[k as 'fun']!) * lack * lack; } s *= L.w; for (const tag of L.tags) s *= n.likes.includes(tag) ? 1.55 : n.dislikes.includes(tag) ? 0.45 : 1; if (id === 'gym' && n.traits.includes('active')) s *= 1.7; if ((id === 'club' || id === 'bar') && n.traits.includes('nightowl')) s *= 1.5; if (weekend && (id === 'beach' || id === 'park' || id === 'mall')) s *= 1.6; if (h > 18 && (id === 'nightmarket' || id === 'bar')) s *= 1.3;
      s *= 1 / (1 + dist(p.door[0], p.door[1], n.x, n.z) / 700); const pals = g.s.npcs.reduce((a, o) => a + (o.place === p.id && this.peek(n.id, o.id) > 25 ? 1 : 0), 0); s *= 1 + Math.min(pals, 3) * 0.25; if (n.place === p.id) s *= 0.25; opts.push({ id: p.id, L, s }); }
    opts.sort((a, b) => b.s - a.s); const top = opts.slice(0, 4), home = 9 + (100 - n.needs.energy) * 0.12 + (n.traits.includes('lazy') ? 6 : 0) + (n.traits.includes('shy') ? 4 : 0) + (h > 21 && !owl ? 14 : 0); let sum = home + top.reduce((a, o) => a + o.s, 0), r = rand(sum);
    for (const o of top) if ((r -= o.s) < 0) return this.goTo(n, o.id, { type: o.L.act, label: o.L.label, until: t + rand(o.L.mins[0], o.L.mins[1]) }); this.goTo(n, n.home, { type: 'home', label: 'อยู่บ้าน', until: t + rand(40, 100) });
  }
  goTo(n: Npc, place: string, act: Npc['act']) {
    if (n.place === place && !n.travel) { n.act = act; return; } const W = this.g.world, a = n.place ? W.byId.get(n.place)! : null, b = W.byId.get(place)!;
    if (a && !a.outdoor) { n.x = a.door[0]; n.z = a.door[1]; } const spot: [number, number] = b.outdoor ? this.spot(b.area!) : b.door, d = dist(n.x, n.z, spot[0], spot[1]), dur = act.until - this.g.s.time;
    n.place = null; n.act = act; const car = d > 120 && !n.kid; act.until = this.g.s.time + dur + d / (car ? 11 : WALK) * 1.3;
    if (car) { const path = W.drivePath(n.x, n.z, spot[0], spot[1]); n.travel = { path, i: 0, mode: 'car', dest: place }; if (path.length) { n.x = path[0][0]; n.z = path[0][1]; } }
    else n.travel = { path: W.walkPath(n.x, n.z, spot[0], spot[1]), i: 0, mode: 'walk', dest: place };
  }
  private spot(a: number[]): [number, number] { for (let i = 0; i < 12; i++) { const q = { x: rand(a[0], a[2]), z: rand(a[1], a[3]) }; if (!this.g.world.collide(q, 0.6)) return [q.x, q.z]; } return [(a[0] + a[2]) / 2, a[1]]; }
  private move(n: Npc, m: number) {
    const T = n.travel!; if (T.mode === 'car' && this.g.traffic.controls(n.id)) return; // รถที่อยู่ในฉากให้ TrafficManager ขับ
    const p = this.g.s.player, far = !!p.place || dist(n.x, n.z, p.x, p.z) > 170; let left = m * (T.mode === 'car' ? 12 : WALK * (n.kid ? 0.85 : 1)) * (far ? 7 : 1);
    while (left > 0 && T.i < T.path.length) { const [tx, tz] = T.path[T.i], d = dist(n.x, n.z, tx, tz); if (d > 0.01) { const want = Math.atan2(tx - n.x, tz - n.z); n.yaw += angDiff(n.yaw, want) * Math.min(1, m * 8); } if (d <= left) { n.x = tx; n.z = tz; left -= d; T.i++; } else { n.x += (tx - n.x) / d * left; n.z += (tz - n.z) / d * left; left = 0; } }
    if (T.i >= T.path.length) this.arrive(n, T.dest, n.act);
  }
  arrive(n: Npc, place: string, act: Npc['act']) { const p = this.g.world.byId.get(place)!; n.travel = null; n.place = place; n.act = act; if (p.outdoor) { const a = p.area!; if (n.x < a[0] || n.x > a[2] || n.z < a[1] || n.z > a[3]) { const s = this.spot(a); n.travel = { path: [s], i: 0, mode: 'walk', dest: place }; n.place = null; if (dist(n.x, n.z, s[0], s[1]) > 60) { n.x = s[0]; n.z = s[1]; } } } else { n.x = p.door[0]; n.z = p.door[1]; } }
  private stroll(n: Npc, m: number) { if (n.act.type === 'work' || !chance(m * 0.02)) return; const a = this.g.world.byId.get(n.place!)!.area!, x = clamp(n.x + rand(-14, 14), a[0], a[2]), z = clamp(n.z + rand(-9, 9), a[1], a[3]), q = { x, z }; if (this.g.world.collide(q, 0.6)) return; n.travel = { path: [[q.x, q.z]], i: 0, mode: 'walk', dest: n.place! }; n.place = null; }

  // ── NPC ↔ NPC ──
  rel(a: string, b: string) { const k = a < b ? a + '|' + b : b + '|' + a; return this.g.s.npcRels[k] ??= { f: 0, r: 0 }; }
  peek(a: string, b: string) { return this.g.s.npcRels[a < b ? a + '|' + b : b + '|' + a]?.f ?? 0; }
  compat(a: Npc, b: Npc) { let c = 0; for (const l of a.likes) { if (b.likes.includes(l)) c += 0.22; if (b.dislikes.includes(l)) c -= 0.2; } for (const t of a.traits) { if (b.traits.includes(t)) c += 0.08; const o = TRAITS[t].opp; if (o && b.traits.includes(o)) c -= 0.12; } return c; }
  private socialize() {
    const g = this.g, by = new Map<string, Npc[]>(); for (const n of g.s.npcs) if (!n.travel && n.place && n.act.type !== 'sleep') (by.get(n.place) ?? by.set(n.place, []).get(n.place)!).push(n);
    for (const [, l] of by) { if (l.length < 2) continue; for (let i = 0; i < Math.ceil(l.length / 4); i++) { const a = pick(l), b = pick(l); if (a !== b) this.meetUp(a, b); } }
  }
  meetUp(a: Npc, b: Npc) {
    const g = this.g, r = this.rel(a.id, b.id), c = this.compat(a, b), hot = (a.traits.includes('hothead') ? 0.1 : 0) + (b.traits.includes('hothead') ? 0.1 : 0), good = chance(clamp(0.62 + c + r.f / 300 - hot + (a.mood + b.mood - 110) / 400, 0.08, 0.95)), was = r.f; r.f = clamp(r.f + (good ? rand(3, 8) : -rand(4, 11)), -100, 100);
    for (const n of [a, b]) { n.needs.social = clamp(n.needs.social + (good ? 12 : 3)); n.mood = clamp(n.mood + (good ? 3 : -7)); } const A = short(a.name), B = short(b.name);
    void was; if (r.f >= 40 && r.tag !== 'friend') { g.news(r.tag === 'enemy' ? `${A} กับ ${B} คืนดีกันแล้ว` : `${A} กับ ${B} กลายเป็นเพื่อนกัน`); r.tag = 'friend'; } if (r.f <= -40 && r.tag !== 'enemy') { g.news(`${A} กับ ${B} ทะเลาะกันจนไม่มองหน้า`); r.tag = 'enemy'; }
    if (!a.kid && !b.kid && good && r.f > 30 && c > 0.02) { const taken = (n: Npc) => !!g.s.rels[n.id]?.dating || Object.entries(g.s.npcRels).some(([k, v]) => v.dating && k.split('|').includes(n.id)); r.r = clamp(r.r + rand(1, 5)); if (r.r > 45 && !r.dating && !taken(a) && !taken(b)) { r.dating = true; g.news(`${A} กับ ${B} เปิดตัวว่ากำลังคบกัน`); } } if (r.dating && r.f < 5) { r.dating = false; r.r = 0; g.news(`${A} กับ ${B} เลิกกันแล้ว`); }
    if (this.near().includes(a)) g.bus.emit('speech', { who: a.id, text: good ? pick(['ฮ่า ๆ จริงดิ', 'เห็นด้วยเลย', 'ไว้ไปกินข้าวกัน', 'คิดถึงเลย ไม่เจอนาน']) : pick(['พูดอะไรของเธอ', 'ไม่เห็นด้วยเลย', 'เงียบไปเลย']) });
  }
  rehome(n: Npc) { n.home = pick(this.g.world.npcHomes); }
  adopt(name: string, g: 'm' | 'f') {
    const p = this.g.s.player, look: Look = { ...defaultLook(g), skin: p.look.skin, hairC: p.look.hairC, topC: pick(CLOTH_COLORS), botC: pick(CLOTH_COLORS), hair: g === 'f' ? 'pony' : 'short', bottom: 'shorts', height: 0.66, build: 0.95, eye: 1.2 };
    const n: Npc = { id: 'kid' + this.g.s.counters.id++, name, g, age: 7, bio: 'สมาชิกใหม่ของบ้าน กำลังเรียนรู้โลกใบนี้', look, job: null, home: p.home, traits: [pick(['kind', 'funny', 'creative', 'active'])], likes: ['games', 'nature', 'food'], dislikes: ['money', 'books'], needs: { hunger: 80, energy: 90, social: 70, fun: 70, hygiene: 80 }, mood: 75, carC: '#fff', kid: true, born: this.g.time.day, place: p.home, x: 0, z: 0, yaw: 0, act: { type: 'home', label: 'เล่นอยู่บ้าน', until: this.g.s.time + 60 }, travel: null, lastWork: -1 };
    this.g.s.npcs.push(n); this.map.set(n.id, n); const r = this.g.rels.get(n.id); r.met = true; r.family = true; r.f = 55; this.g.news(`ครอบครัว ${p.name} ต้อนรับ ${name}`); this.g.stat('kids'); this.g.missions.check(); return n;
  }
  private birthdays() { for (const n of this.g.s.npcs) if (n.kid && this.g.time.day - (n.born ?? 0) > 0 && (this.g.time.day - (n.born ?? 0)) % 10 === 0 && n.age < 15) { n.age++; n.look.height = Math.min(0.92, n.look.height + 0.03); this.g.bus.emit('toast', { text: `วันเกิด${n.name}! ครบ ${n.age} ขวบ`, icon: 'cake', tone: 'good' }); } }
}
