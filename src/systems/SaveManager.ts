import type { Game } from '../core/Game';
import type { GameState } from '../core/types';
const KEY = 'bkk-life:'; export const VERSION = 2;
export interface SlotInfo { slot: string; name: string; day: number; money: number; time: number; at: number }
/** เซฟลง localStorage; ถ้าเบราว์เซอร์ปิดกั้น จะเก็บในหน่วยความจำและยังส่งออกเป็นรหัสได้ */
export class SaveManager {
  private mem = new Map<string, string>(); blocked = false;
  constructor(private g: Game) {}
  private w(k: string, v: string) { this.mem.set(k, v); try { localStorage.setItem(KEY + k, v); this.blocked = false; } catch { this.blocked = true; } }
  private r(k: string) { try { return localStorage.getItem(KEY + k) ?? this.mem.get(k) ?? null; } catch { return this.mem.get(k) ?? null; } }
  save(slot: string) { if (!this.g.s) return; this.w(slot, JSON.stringify({ at: Date.now(), s: this.g.s })); }
  auto() { if (this.g.started && !this.g.vehicles.race && !this.g.combat.busyDown) this.save('auto'); }
  list(): SlotInfo[] { const o: SlotInfo[] = []; for (const slot of ['auto', '1', '2', '3']) { const t = this.r(slot); if (!t) continue; try { const d = JSON.parse(t); if (d.s?.v === VERSION) o.push({ slot, name: d.s.player.name, day: Math.floor(d.s.time / 1440) + 1, money: d.s.player.money, time: d.s.time, at: d.at }); } catch { /* เซฟเสีย ข้าม */ } } return o; }
  load(slot: string) { const t = this.r(slot); if (!t) return false; return this.restore(JSON.parse(t).s); }
  private restore(s: GameState) { if (s?.v !== VERSION || !s.player || !Array.isArray(s.npcs)) return false; this.g.start(s); return true; }
  remove(slot: string) { this.mem.delete(slot); try { localStorage.removeItem(KEY + slot); } catch { /* ไม่มีที่เก็บ */ } }
  export() { return btoa(unescape(encodeURIComponent(JSON.stringify(this.g.s)))); }
  import(code: string) { try { return this.restore(JSON.parse(decodeURIComponent(escape(atob(code.trim()))))); } catch { return false; } }
}
