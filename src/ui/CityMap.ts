/** แผนที่เมืองวาดครั้งเดียวเป็นภาพ ใช้ทั้งมินิแมปและแผนที่เต็ม */
import { DISTRICTS, DISTRICT_MAP } from '../core/content';
import type { Game } from '../core/Game';
import { dist } from '../core/util';
import { BEACH_Z, BUS_STOPS, CITY_D, CITY_W, COLS, P, ROAD, ROWS, SEA_Z } from '../systems/WorldManager';
export const MX0 = -20, MZ0 = -16, MW = CITY_W + 40, MH = SEA_Z + 60 - MZ0, S = 2.5;
export class CityMap {
  base = document.createElement('canvas');
  constructor(private g: Game) { this.base.width = MW * S; this.base.height = MH * S; this.paint(this.base.getContext('2d')!); }
  private paint(c: CanvasRenderingContext2D) {
    c.scale(S, S); c.translate(-MX0, -MZ0); c.fillStyle = '#a9bf86'; c.fillRect(MX0, MZ0, MW, MH); c.fillStyle = '#5fb7b5'; c.fillRect(MX0, SEA_Z - 6, MW, 80); c.fillStyle = '#ecd9ab'; c.fillRect(MX0, BEACH_Z - 1, MW, SEA_Z - BEACH_Z - 3); c.fillStyle = '#8d948f'; c.fillRect(-8, -8, CITY_W + 16, CITY_D + 16);
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) { const D = DISTRICT_MAP[r][k]; c.fillStyle = '#e8dfc8'; c.fillRect(k * P + ROAD / 2, r * P + ROAD / 2, P - ROAD, P - ROAD); c.globalAlpha = 0.42; c.fillStyle = D === 'P' ? '#6aa84f' : DISTRICTS[D]?.color ?? '#999'; c.fillRect(k * P + ROAD / 2, r * P + ROAD / 2, P - ROAD, P - ROAD); c.globalAlpha = 1; }
    c.fillStyle = 'rgba(60,66,60,.28)'; for (const f of this.g.world.fillers) c.fillRect(f.box.x0, f.box.z0, f.box.x1 - f.box.x0, f.box.z1 - f.box.z0); for (const p of this.g.world.places) if (p.box && !p.npcHome) { c.fillStyle = '#fff7e8'; c.strokeStyle = '#4a4438'; c.lineWidth = 0.8; c.fillRect(p.box.x0, p.box.z0, p.box.x1 - p.box.x0, p.box.z1 - p.box.z0); c.strokeRect(p.box.x0, p.box.z0, p.box.x1 - p.box.x0, p.box.z1 - p.box.z0); }
    c.fillStyle = '#9a7048'; c.fillRect(397, CITY_D + 44, 6, 52); c.strokeStyle = '#f4e7bd'; c.lineWidth = 0.5; c.setLineDash([4, 4]); c.beginPath(); for (let i = 0; i <= ROWS; i++) { c.moveTo(0, i * P); c.lineTo(CITY_W, i * P); } for (let i = 0; i <= COLS; i++) { c.moveTo(i * P, 0); c.lineTo(i * P, CITY_D); } c.stroke(); c.setLineDash([]); c.fillStyle = '#e8553f'; for (const s of BUS_STOPS) { c.beginPath(); c.arc(s[0], s[1], 2.4, 0, 7); c.fill(); }
  }
  route(): [number, number][] { const g = this.g, w = g.way, p = g.s.player; if (!w || p.place) return []; const d = dist(p.x, p.z, w.x, w.z); return g.vehicles.driving || g.traffic.ride ? [[p.x, p.z], ...g.world.drivePath(p.x, p.z, w.x, w.z), [w.x, w.z]] : d < 14 ? [[p.x, p.z], [w.x, w.z]] : [[p.x, p.z], ...g.world.walkPath(p.x, p.z, w.x, w.z)]; }
  /** วาดแบบมีศูนย์กลางที่ผู้เล่น; span = เมตรตามแนวกว้าง */
  draw(cv: HTMLCanvasElement, span: number | null, yaw = 0) {
    const g = this.g, c = cv.getContext('2d')!, w = cv.width, h = cv.height, p = g.s.player, pl = p.place ? g.world.byId.get(p.place)! : null, px = pl ? pl.door[0] : p.x, pz = pl ? pl.door[1] : p.z; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#5fb7b5'; c.fillRect(0, 0, w, h); const k = span ? w / span : w / MW; if (span) { c.translate(w / 2, h / 2); c.rotate(yaw); c.scale(k, k); c.translate(-px, -pz); } else { c.scale(k, k); c.translate(-MX0, -MZ0); } c.drawImage(this.base, MX0, MZ0, MW, MH);
    const u = 1 / k * (devicePixelRatio > 1 ? 2 : 1), R = this.route(); if (R.length) { c.strokeStyle = '#ffb52e'; c.lineWidth = 4.5 * u; c.lineJoin = c.lineCap = 'round'; c.beginPath(); R.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.stroke(); }
    const dot = (x: number, z: number, r: number, col: string) => { c.fillStyle = col; c.strokeStyle = '#12302f'; c.lineWidth = 1.2 * u; c.beginPath(); c.arc(x, z, r * u, 0, 7); c.fill(); c.stroke(); }; for (const n of g.s.npcs) { const r = g.s.rels[n.id]; if (!r?.met || n.place && !g.world.byId.get(n.place)!.outdoor) continue; dot(n.x, n.z, 3, r.dating || r.family ? '#ff8fa0' : r.f < -15 ? '#7a2f3a' : '#fff7e8'); } for (const q of p.cars) dot(q.x, q.z, 3.4, q.color);
    if (g.s.gig) { const q = g.world.byId.get(g.s.gig.picked ? g.s.gig.to : g.s.gig.from)!; dot(q.door[0], q.door[1], 5, '#5fd0a0'); } if (g.way) dot(g.way.x, g.way.z, 5.5, '#ffb52e'); const rc = g.vehicles.race; if (rc) { const q = rc.pts[Math.min(rc.i, rc.pts.length - 1)]; dot(q[0], q[1], 7, '#ff5d4d'); dot(rc.rival.x, rc.rival.z, 5, '#7a4fd0'); }
    c.save(); c.translate(px, pz); c.rotate(-p.yaw + Math.PI); c.fillStyle = '#ff5d4d'; c.strokeStyle = '#fff7e8'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(0, -9 * u); c.lineTo(6 * u, 7 * u); c.lineTo(0, 3.5 * u); c.lineTo(-6 * u, 7 * u); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
}
