/** Composition root: ถือ state ก้อนเดียว ประกอบ manager และเดินเวลา */
import { blocksBath } from './bath';
import { ITEMS, OBJS, type EvChoice, type Fx } from './content';
import { EventBus } from './EventBus';
import type { Furn, GameState, Look, Npc } from './types';
import { chance, clamp, fmt } from './util';
import { ActionManager } from '../systems/ActionManager'; import { CareerManager } from '../systems/CareerManager'; import { CharacterManager, newPlayer } from '../systems/CharacterManager';
import { EconomyManager } from '../systems/EconomyManager'; import { MissionManager } from '../systems/MissionManager'; import { NeedsManager } from '../systems/NeedsManager'; import { HotelManager } from '../systems/HotelManager';
import { NPCManager } from '../systems/NPCManager';
import { RelationshipManager } from '../systems/RelationshipManager'; import { SaveManager, VERSION } from '../systems/SaveManager'; import { TimeManager } from '../systems/TimeManager'; import { TrafficManager } from '../systems/TrafficManager';
import { VehicleManager, type DriveInput } from '../systems/VehicleManager'; import { WeatherManager } from '../systems/WeatherManager'; import { WorldManager } from '../systems/WorldManager';
import { TransitManager } from '../systems/TransitManager'; import { CrowdManager } from '../systems/CrowdManager'; import { CombatManager } from '../systems/CombatManager'; import { StoryManager } from '../systems/StoryManager';
interface Ctx { npc?: string; npc2?: string; place?: string; when?: number; kind?: 'hang' | 'date'; offer?: [string, number] | null; v?: Record<string, string> }

export class Game {
  bus = new EventBus(); s!: GameState; started = false; pauses = new Set<string>(); way: { place: string; x: number; z: number } | null = null; input: DriveInput = { gas: 0, steer: 0, brake: false };
  /** ความเร็วเดินของผู้เล่น (วิวเป็นคนตั้ง) และที่นั่ง/เตียงที่มี NPC ใช้อยู่ */
  playerSpeed = 0; occupied = new Map<string, string>();
  world = new WorldManager(this); time = new TimeManager(this); chars = new CharacterManager(this); needs = new NeedsManager(this); weather = new WeatherManager(this); eco = new EconomyManager(this); rels = new RelationshipManager(this);
  npcs = new NPCManager(this); career = new CareerManager(this); traffic = new TrafficManager(this); transit = new TransitManager(this); vehicles = new VehicleManager(this); crowd = new CrowdManager(this); combat = new CombatManager(this); story = new StoryManager(this); missions = new MissionManager(this); actions = new ActionManager(this); save = new SaveManager(this); hotel = new HotelManager(this);

  create(o: { name: string; gender: 'm' | 'f' | 'x'; age: number; look: Look; traits: string[]; goal: string }) {
    const s: GameState = { v: VERSION, seed: 1, time: 7 * 60, player: newPlayer(o), npcs: NPCManager.create(this.world.npcHomes, (type, i) => { const l = this.world.places.filter(p => p.type === type && !p.gen); return l[i % l.length]?.id; }), rels: {}, npcRels: {}, weather: { kind: 'clear', until: 7 * 60 + 400, temp: 27, next: 'cloudy' }, stats: {}, visited: ['home_room'], appts: [], missions: [], doneMissions: [], storyIdx: 0, goalIdx: 0, gig: null, gigOffers: [], msgs: [], news: [], ledger: [], market: EconomyManager.freshMarket(), bills: { rent: 0, util: 0, loan: 0, overdue: 0, next: 3 }, later: [], story: { step: 0, on: false, t: 0, base: 0 }, zones: ['PHY'], wanted: 0, heat: 0, weapons: {}, weapon: 'fist', taken: [], busted: 0, wasted: 0, counters: { id: 1, lastEvent: 7 * 60, lastDay: 0 }, festival: { day: 1, place: 'park' }, settings: this.s?.settings ?? { sound: true, music: true, quality: 1, autonomy: true } };
    this.s = s; this.eco.rollGoods(); this.start(s, true); this.npcs.settle(); this.missions.begin();
    this.msg('ลุงชัย เจ้าของห้อง', 'ยินดีต้อนรับสู่กรุงเทพ ค่าห้องวันละ 350 เก็บทุกสามวันนะ ออกมาหน้าตึกหน่อย ลุงรออยู่');
  }
  start(s: GameState, fresh = false) { this.s = s; this.actions.queue = []; this.actions.current = null; this.pauses.clear(); this.way = null; this.occupied.clear(); this.started = true; if (!fresh) { const ok = (id: string | null | undefined) => !id || this.world.byId.has(id); if (!ok(s.player.place)) s.player.place = 'guesthouse'; for (const n of s.npcs) if (!ok(n.place)) n.place = n.home; if (s.gig && (!ok(s.gig.from) || !ok(s.gig.to))) s.gig = null; this.tidyHomes(); } this.bus.emit('load', undefined); if (s.gig) this.waypoint(s.gig.picked ? s.gig.to : s.gig.from); }

  has(trait: string) { return this.s.player.traits.includes(trait); }
  stat(k: string, n = 1) { this.s.stats[k] = (this.s.stats[k] ?? 0) + n; this.bus.emit('stat', { key: k, n }); }
  furnOf(home: string): Furn[] { const p = this.world.byId.get(home)!; return (this.s.player.furn[home] ??= EconomyManager.furnDefault(p.tpl!)); }
  /** เซฟเก่า: สุขภัณฑ์ย้ายไปอยู่ห้องน้ำแยก และขยับของที่ขวางประตูห้องน้ำ */
  private tidyHomes() { this.furnOf(this.s.player.home); const F = this.s.player.furn; for (const id in F) { const p = this.world.byId.get(id); if (!p) continue; F[id] = F[id].filter(f => f.id !== 'toilet' && f.id !== 'shower'); const I = this.world.interior(p); for (const f of [...F[id]]) { const o = OBJS[f.id]; if (!o) { F[id].splice(F[id].indexOf(f), 1); continue; } const q = f.r % 180 !== 0, [w, d] = o.size; if (o.solid === false || !blocksBath(I, f.x, f.z, q ? d : w, q ? w : d)) continue; F[id].splice(F[id].indexOf(f), 1); const s = this.eco.freeSpot(id, f.id); if (s) F[id].push({ id: f.id, ...s }); else this.s.player.money += Math.round((o.price ?? 0) * 0.5); } } }
  news(text: string) { const n = this.s.news; n.unshift({ t: this.s.time, text }); n.length = Math.min(n.length, 40); }
  msg(from: string, text: string) { const m = this.s.msgs; m.unshift({ t: this.s.time, from, text, read: false }); m.length = Math.min(m.length, 40); this.bus.emit('phone', undefined); }
  waypoint(place: string | null) { const p = place ? this.world.byId.get(place) : null; this.way = p ? { place: p.id, x: p.door[0], z: p.door[1] } : null; }

  /** เหตุผลที่เข้าไม่ได้ หรือ null */
  whyNotEnter(id: string): string | null {
    const p = this.world.byId.get(id)!, me = this.s.player; if (p.outdoor) return null; if (p.home) return me.home === id ? null : me.owned.includes(id) ? null : 'บ้านหลังนี้ยังไม่ใช่ของคุณ ดูราคาในแอปบ้านและที่ดิน';
    if (p.npcHome) { const res = this.s.npcs.filter(n => n.home === id); if (!res.some(n => this.rels.get(n.id).f >= 15)) return res.length ? 'ยังไม่สนิทพอจะเข้าบ้านเขา' : 'ไม่มีใครอยู่บ้านหลังนี้'; if (!res.some(n => n.place === id && this.rels.get(n.id).f >= 15)) return 'เคาะแล้วไม่มีใครมาเปิด'; return null; }
    if (!this.world.unlocked(p.district)) return 'ย่านนี้ยังไม่เปิด'; if (this.s.wanted && this.crowd.peds.some(q => q.role === 'cop' && !q.ko && Math.hypot(q.x - me.x, q.z - me.z) < 14)) return 'ตำรวจตามติดอยู่ หลบเข้าไปไม่ได้';
    if (!this.world.isOpen(p)) return `ปิดอยู่ เปิด ${p.open}:00–${p.close! % 24}:00`; return null;
  }
  enterPlace(id: string, force = false) { if (this.vehicles.driving) this.vehicles.exit();
    const why = force ? null : this.whyNotEnter(id); if (why) { this.bus.emit('toast', { text: why, icon: 'door-closed', tone: 'bad' }); return false; } const p = this.world.byId.get(id)!; if (p.outdoor) return false; this.actions.clear();
    this.s.player.place = id; this.occupied.clear(); this.visit(id); this.bus.emit('enter', id); this.bus.emit('sfx', 'door'); if (this.way?.place === id && !this.s.gig) this.way = null; return true;
  }
  visit(id: string) { const p = this.world.byId.get(id)!; if (!p.npcHome && !p.gen && !this.s.visited.includes(id)) { this.s.visited.push(id); this.missions.check(); } }
  exitPlace() { const p = this.s.player, id = p.place; if (!id) return; this.actions.clear(); const q = this.world.byId.get(id)!; p.place = null; [p.x, p.z] = q.door; p.yaw = q.yaw; this.bus.emit('exit', id); this.bus.emit('sfx', 'door'); }

  /** ใช้ผลของตัวเลือกเหตุการณ์ */
  resolve(c: EvChoice, x: Ctx) {
    let fx = c.fx, res = c.res; if (c.risk) { const p = c.risk.p - (c.skill ? this.chars.level(c.skill) * 0.045 : 0); if (chance(p)) { fx = c.risk.fx; res = c.risk.res; } else if (c.skill) this.chars.gain(c.skill, 15); }
    this.applyFx(fx, x); this.bus.emit('toast', { text: fmt(res, x.v ?? {}), icon: 'sparkles', tone: (fx.rel ?? 0) < 0 || (fx.money ?? 0) < 0 || (fx.perf ?? 0) < 0 ? 'info' : 'good' }); this.missions.check();
  }
  applyFx(fx: Fx, x: Ctx) {
    const p = this.s.player, need: Record<string, number> = {}; for (const k in fx) { const v = fx[k]; switch (k) {
      case 'money': if (v > 0) this.eco.earn(v, 'เหตุการณ์'); else this.eco.spend(-v, 'เหตุการณ์', true); break; case 'rep': p.rep = clamp(p.rep + (v > 0 && this.has('kind') ? v * 1.3 : v)); break; case 'fame': p.fame = clamp(p.fame + v); break;
      case 'rel': if (x.npc) { this.rels.meet(x.npc, 0); this.rels.change(x.npc, v, 0, fx.mem); } break; case 'rel2': if (x.npc2) { this.rels.meet(x.npc2, 0); this.rels.change(x.npc2, v, 0, fx.mem); } break; case 'romance': if (x.npc) this.rels.change(x.npc, 0, v); break;
      case 'appt': if (x.npc && x.place) this.missions.schedule(x.npc, x.place, x.when!, v); break; case 'job': if (x.offer) this.career.apply(x.offer[0], x.offer[1]); break; case 'skill': this.chars.gain(v[0], v[1]); break; case 'jobskill': { const c = this.career.def(); if (c) this.chars.gain(c.skill, v); break; } case 'perf': if (p.job) p.job.perf = clamp(p.job.perf + v); break;
      case 'later': this.s.later.push({ t: this.s.time + v.days * 1440, npc: x.npc!, p: v.p, money: v.money, ok: fmt(v.okmsg, x.v ?? {}), no: fmt(v.nomsg, x.v ?? {}), norel: v.norel }); break; case 'mem': break; case 'item': this.eco.give(v); break; default: need[k] = v; } }
    this.needs.add(need);
  }
  /** เดินเวลาแบบไม่ผูกเฟรม ใช้กับการข้ามเวลาและการทดสอบ */
  simulate(mins: number) { while (mins > 0) { const m = Math.min(mins, 1); this.step(m); mins -= m; } }
  private step(m: number) { this.time.advance(m); this.needs.tick(m); this.npcs.update(m); }
  /** dt = วินาทีจริง; คืนจำนวนนาทีเกมที่ผ่านไป */
  update(dt: number): number {
    if (!this.started || this.pauses.size) return 0; const drive = !!this.vehicles.driving, sp = drive || this.traffic.ride ? Math.min(1, this.time.speed) : this.time.speed; if (!sp) return 0; const total = dt * sp * this.actions.ff; let left = total;
    while (left > 1e-6 && !this.pauses.size) { const m = Math.min(left, 0.5); this.step(m); this.actions.update(m); left -= m; } const live = dt * sp; this.transit.update(live); this.traffic.update(Math.min(total, live * 3)); this.vehicles.update(dt, this.input); this.crowd.update(Math.min(0.1, dt)); this.combat.update(dt); this.story.update(dt); this.missions.update(); return total;
  }
  itemName(id: string) { return ITEMS[id].name; }
  npc(id: string): Npc { return this.npcs.get(id)!; }
}
