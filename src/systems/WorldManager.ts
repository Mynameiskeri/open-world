/** ผังเมือง: คำนวณตำแหน่งบล็อก อาคาร ประตู ทางเดินเท้า ถนน และการชน — ไม่มี three.js */
import { DISTRICT_MAP, DISTRICTS, INTERIORS, OBJS, PLACES } from '../core/content';
import type { Box, Place, WorldObj } from '../core/types';
import { clamp, dist, seeded } from '../core/util';
import type { Game } from '../core/Game';

export const P = 76, ROAD = 14, COLS = 8, ROWS = 5, LOT = 53 / 3;
export const CITY_W = COLS * P, CITY_D = ROWS * P;
export const BEACH_Z = CITY_D + 7, SEA_Z = CITY_D + 62;
export interface Filler { box: Box; district: string; face: 1 | -1; span: number; seed: number; npcHome?: string }

export class WorldManager {
  places: Place[] = []; byId = new Map<string, Place>(); fillers: Filler[] = []; npcHomes: string[] = [];
  outdoor: WorldObj[] = []; cells = new Map<string, Box[]>(); solids: Box[] = [];
  constructor(private g: Game) { this.build(); }

  districtAt(x: number, z: number) {
    if (z > CITY_D + 5) return 'B';
    const c = clamp(Math.floor(x / P), 0, COLS - 1), r = clamp(Math.floor(z / P), 0, ROWS - 1);
    return DISTRICT_MAP[r][c];
  }
  districtName(x: number, z: number) { return DISTRICTS[this.districtAt(x, z)].name; }

  private lotBox(c: number, r: number, side: 'N' | 'S', lot: number, span: number, h: number, setback = 0, inset = 0.25): Box {
    const x0 = c * P + 11.5 + LOT * lot + inset, x1 = x0 + LOT * span - inset * 2, bz = r * P;
    return side === 'N' ? { x0, x1, z0: bz + 11.5 + setback, z1: bz + 37, h } : { x0, x1, z0: bz + 39, z1: bz + 64.5 - setback, h };
  }
  private build() {
    const used = new Set<string>(), rng = seeded(77);
    for (const d of PLACES) {
      let door: [number, number], box: Box | null = null, face: 1 | -1 = 1, district = 'B';
      if (d.outdoor) { door = d.entry!; district = this.districtAt(door[0], door[1]); }
      else if (d.at) {
        const [w, dp] = d.size!; box = { x0: d.at[0] - w / 2, x1: d.at[0] + w / 2, z0: d.at[1] - dp / 2, z1: d.at[1] + dp / 2, h: 6 }; face = -1;
        door = [d.at[0], box.z0 - 1.4];
      } else {
        const [c, r] = d.block!; district = DISTRICT_MAP[r][c];
        for (let i = 0; i < d.span!; i++) { const k = `${c},${r},${d.side},${d.lot! + i}`; if (used.has(k)) throw new Error('lot ซ้ำ ' + k + ' ' + d.id); used.add(k); }
        const house = d.type === 'home' && 'SR'.includes(district) && d.id !== 'home_room';
        const h: Record<string, number> = { office: 78, home_condo: 58, hospital: 26, mall: 20, townhall: 16, bank: 22, home_room: 12, club: 11, cinema: 15, factory: 13, library: 13 };
        box = this.lotBox(c, r, d.side!, d.lot!, d.span!, h[d.id] ?? (house ? 6.5 : 8.5), house ? 5 : 0, 0.5);
        face = d.side === 'N' ? -1 : 1;
        door = [(box.x0 + box.x1) / 2, face < 0 ? box.z0 - 1.4 : box.z1 + 1.4];
      }
      this.add({ ...d, door, box, face, district });
    }
    // อาคารรอง: บ้านของ NPC (เข้าได้เมื่อสนิท) และอาคารเติมเมือง
    const homes: Filler[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const dist = DISTRICT_MAP[r][c]; if (dist === 'P') continue;
      for (const side of ['N', 'S'] as const) for (let lot = 0; lot < 3; lot++) {
        if (used.has(`${c},${r},${side},${lot}`)) continue;
        let span = 1; const wide = dist === 'I' || dist === 'D' || dist === 'H';
        if (wide && lot < 2 && !used.has(`${c},${r},${side},${lot + 1}`) && rng() < 0.6) { span = 2; used.add(`${c},${r},${side},${lot + 1}`); }
        const hs: Record<string, [number, number]> = { S: [4.4, 6.5], R: [7, 14], D: [26, 70], H: [12, 22], E: [9, 17], I: [8, 14] };
        const h = hs[dist][0] + rng() * (hs[dist][1] - hs[dist][0]);
        const f: Filler = { box: this.lotBox(c, r, side, lot, span, h, dist === 'S' ? 6 : dist === 'R' ? 3 : 0, dist === 'S' ? 2.4 : 0.35), district: dist, face: side === 'N' ? -1 : 1, span, seed: Math.floor(rng() * 1e9) };
        if (dist === 'S') f.box[side === 'N' ? 'z1' : 'z0'] += side === 'N' ? -9 : 9;
        this.fillers.push(f); if (dist === 'S' || dist === 'R') homes.push(f);
      }
    }
    const step = Math.floor(homes.length / 24);
    for (let i = 0; i < 24; i++) {
      const f = homes[i * step], id = 'nh' + i; f.npcHome = id; f.box.h = Math.min(f.box.h, 9);
      const door: [number, number] = [(f.box.x0 + f.box.x1) / 2, f.face < 0 ? f.box.z0 - 1.4 : f.box.z1 + 1.4];
      this.npcHomes.push(id);
      this.add({ id, name: 'บ้านเลขที่ ' + (11 + i * 7), type: 'npchome', tpl: 'npchome', door, box: f.box, face: f.face, district: f.district, npcHome: true });
    }
    for (const p of this.places) if (p.box) this.solids.push(p.box);
    for (const f of this.fillers) if (!f.npcHome) this.solids.push(f.box);
    this.buildOutdoor();
    for (const b of this.solids) for (let cx = Math.floor((b.x0 - 3) / 38); cx <= Math.floor((b.x1 + 3) / 38); cx++) for (let cz = Math.floor((b.z0 - 3) / 38); cz <= Math.floor((b.z1 + 3) / 38); cz++) {
      const k = cx + ',' + cz; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b);
    }
  }
  private add(p: Place) { this.places.push(p); this.byId.set(p.id, p); }
  private buildOutdoor() {
    let n = 0;
    const o = (type: string, x: number, z: number, r = 0) => { const def = OBJS[type]; if (!def) throw new Error(type); this.outdoor.push({ uid: 'o' + n++, type, def, x, z, r, outdoor: true });
      if (def.solid !== false) { const s = Math.abs(Math.sin(r * Math.PI / 180)) > 0.7, w = (s ? def.size[1] : def.size[0]) / 2, d = (s ? def.size[0] : def.size[1]) / 2; this.solids.push({ x0: x - w, x1: x + w, z0: z - d, z1: z + d, h: 1 }); } };
    // สวนกลางเมือง บล็อก (3,2) กลางที่ x 266 z 190
    o('o_fountain', 266, 190);
    for (const [x, z, r] of [[256, 181, 0], [276, 181, 0], [256, 199, 180], [276, 199, 180], [244, 190, 90], [288, 190, -90]]) o('o_bench', x, z, r);
    o('o_yoga', 247, 173); o('o_yoga', 285, 207); o('o_jog', 270, 168); o('o_vending', 262, 168);
    // หาด
    for (let i = 0; i < 9; i++) o('o_lounger', 250 + i * 6, 419 + (i % 2) * 2, 0);
    o('o_volley', 150, 416); o('o_sand', 340, 424); o('o_sand', 122, 426); o('o_swim', 320, 432); o('o_swim', 180, 432); o('o_pier', 402, 474, 0); o('o_pier', 398, 474, 0);
    o('o_vending', 300, 397, 0); o('o_bench', 292, 397, 0); o('o_bench', 312, 397, 0);
    // ปั๊มน้ำมันสองแห่ง
    for (const [x, z] of [[3 * P + 7 + 58, 9.6], [6 * P + 8.6, 3 * P + 52]]) o('o_pump', x, z, 0);
    // ป้ายรถเมล์ + ถังขยะ
    for (const [x, z, r] of BUS_STOPS) o('o_busstop', x, z, r);
    for (const [c, r] of [[1, 1], [2, 2], [4, 2], [5, 3], [3, 4], [6, 4], [2, 0], [6, 1]]) o('o_bin', c * P + 8.6, r * P + 30);
  }
  /** วัตถุในอาคาร */
  objectsIn(placeId: string): WorldObj[] {
    const p = this.byId.get(placeId)!; if (!p.tpl) return [];
    const furn = p.type === 'home' ? this.g.furnOf(placeId) : INTERIORS[p.tpl].objects.map(([id, x, z, r]) => ({ id, x, z, r }));
    return furn.map((f, i) => ({ uid: 'i' + i, type: f.id, def: OBJS[f.id], x: f.x, z: f.z, r: f.r, outdoor: false }));
  }
  isOpen(p: Place, t = this.g.s.time) {
    if (p.open === undefined) return true;
    const h = (t % 1440) / 60; return (h >= p.open && h < p.close!) || h + 24 < p.close!;
  }
  /** ดันวงกลมออกจากกล่องทึบ คืนค่าว่าชนไหม */
  collide(pos: { x: number; z: number }, rad: number): boolean {
    let hit = false;
    for (const b of this.cells.get(Math.floor(pos.x / 38) + ',' + Math.floor(pos.z / 38)) ?? []) {
      const nx = clamp(pos.x, b.x0, b.x1), nz = clamp(pos.z, b.z0, b.z1), dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue; hit = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = nx + dx / d * rad; pos.z = nz + dz / d * rad; }
      else { const l = pos.x - b.x0, r = b.x1 - pos.x, t = pos.z - b.z0, m = b.z1 - pos.z, k = Math.min(l, r, t, m); if (k === l) pos.x = b.x0 - rad; else if (k === r) pos.x = b.x1 + rad; else if (k === t) pos.z = b.z0 - rad; else pos.z = b.z1 + rad; }
    }
    const onPier = Math.abs(pos.x - 400) < 3.6 && pos.z > CITY_D;
    const maxZ = onPier ? 473.4 : SEA_Z + 5; const ox = pos.x, oz = pos.z;
    pos.x = clamp(pos.x, -9, CITY_W + 9); pos.z = clamp(pos.z, -9, maxZ);
    if (pos.z > SEA_Z + 5) pos.x = clamp(pos.x, 397.2, 402.8);
    return hit || ox !== pos.x || oz !== pos.z;
  }
  /** เส้นทางเดินเท้าเลียบทางเท้า ข้ามถนนที่หัวมุม */
  walkPath(ax: number, az: number, bx: number, bz: number): [number, number][] {
    const line = (z: number) => { if (z > CITY_D + 5) return CITY_D + 9.2; const r = Math.floor(z / P), l = z - r * P; return r * P + (l < 38 ? 9.2 : 66.8); };
    const za = line(az), zb = line(bz), path: [number, number][] = [];
    if (dist(ax, az, bx, bz) < 14 || (za === zb && Math.abs(ax - bx) < 40)) { if (Math.abs(az - za) > 3 && za === zb) path.push([ax, za], [bx, zb]); path.push([bx, bz]); return path; }
    path.push([ax, za]);
    if (za !== zb) { const mid = (ax + bx) / 2, i = clamp(Math.round(mid / P), 0, COLS); let xc = i * P + (mid > i * P ? 9.2 : -9.2); if (i === 0) xc = 9.2; if (i === COLS) xc = COLS * P - 9.2; path.push([xc, za], [xc, zb]); }
    path.push([bx, zb], [bx, bz]); return path;
  }
  /** เส้นทางรถ ชิดซ้ายตามถนนไทย */
  drivePath(ax: number, az: number, bx: number, bz: number): [number, number][] {
    const road = (z: number) => clamp(Math.round(z / P), 0, ROWS), ja = road(az), jb = road(bz), nodes: [number, number][] = [[ax, ja * P]];
    if (ja === jb) nodes.push([bx, jb * P]);
    else { const i = clamp(Math.round((ax + bx) / 2 / P), 0, COLS); nodes.push([i * P, ja * P], [i * P, jb * P], [bx, jb * P]); }
    return this.laneOffset(nodes);
  }
  laneOffset(nodes: [number, number][], off = 3.4): [number, number][] {
    const n = nodes.filter((p, i) => !i || dist(p[0], p[1], nodes[i - 1][0], nodes[i - 1][1]) > 0.5); if (n.length < 2) return n;
    const left = (i: number): [number, number] => { const dx = Math.sign(Math.round(n[i + 1][0] - n[i][0])), dz = Math.sign(Math.round(n[i + 1][1] - n[i][1])); return [dz * off, -dx * off]; };
    return n.map((p, i) => { if (i === 0) { const l = left(0); return [p[0] + l[0], p[1] + l[1]]; } if (i === n.length - 1) { const l = left(i - 1); return [p[0] + l[0], p[1] + l[1]]; }
      const a = left(i - 1), b = left(i); return a[0] === b[0] && a[1] === b[1] ? [p[0] + a[0], p[1] + a[1]] : [p[0] + a[0] + b[0], p[1] + a[1] + b[1]]; });
  }
  nearestStop(x: number, z: number) { return BUS_STOPS.map((s, i) => ({ i, d: dist(x, z, s[0], s[1]) })).sort((a, b) => a.d - b.d)[0].i; }
}
export const BUS_STOPS: [number, number, number, string][] = [
  [P + 24, 68.2, 0, 'ชานเมืองบ้านสวน'], [2 * P + 24, 2 * P + 7.8, 180, 'คลองพักอาศัย'], [4 * P + 52, 2 * P + 7.8, 180, 'ดาวน์ทาวน์'],
  [7 * P + 24, 3 * P + 7.8, 180, 'นทีพลาซ่า'], [3 * P + 56, 4 * P + 7.8, 180, 'ย่านแสงสี'], [6 * P + 24, 68.2, 0, 'นิคมอุตสาหกรรม'], [330, CITY_D + 8.2, 180, 'หาดอ่าวนที'],
];
