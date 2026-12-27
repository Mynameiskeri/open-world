/** รวมรูปทรงพื้นฐานเป็น geometry ก้อนเดียวต่อวัสดุ เพื่อลด draw call */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
interface Buf { p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }
const cache = new Map<string, THREE.BufferGeometry>(); const geo = (k: string, f: () => THREE.BufferGeometry) => cache.get(k) ?? (cache.set(k, f()), cache.get(k)!);
const cc = new Map<string, THREE.Color>(); export const col = (h: string) => cc.get(h) ?? (cc.set(h, new THREE.Color(h)), cc.get(h)!);
const T = new THREE.Matrix4(), T2 = new THREE.Matrix4(), N3 = new THREE.Matrix3(), V = new THREE.Vector3(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), O = new THREE.Vector3();
export class MeshBuilder {
  buf = new Map<string, Buf>(); base = new THREE.Matrix4();
  origin(x: number, y: number, z: number, ry = 0) { this.base.makeRotationY(ry).setPosition(x, y, z); return this; }
  add(g: THREE.BufferGeometry, mat: string, color: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const b = this.buf.get(mat) ?? (this.buf.set(mat, { p: [], n: [], u: [], c: [], i: [] }), this.buf.get(mat)!); T.compose(O.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)); T2.multiplyMatrices(this.base, T); N3.getNormalMatrix(T2);
    const P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, off = b.p.length / 3, C = col(color); for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i).applyMatrix4(T2); b.p.push(V.x, V.y, V.z); V.fromBufferAttribute(Nn, i).applyMatrix3(N3).normalize(); b.n.push(V.x, V.y, V.z); b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); b.c.push(C.r, C.g, C.b); }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.i.push(off + g.index.getX(i)); else for (let i = 0; i < P.count; i++) b.i.push(off + i); return this;
  }
  /** y = ฐานล่าง */
  box(m: string, c: string, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0) { return this.add(geo('b', () => new THREE.BoxGeometry(1, 1, 1)), m, c, x, y + h / 2, z, w, h, d, rx, ry, rz); }
  rbox(m: string, c: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.06, ry = 0, rx = 0, rz = 0) { r = Math.min(r, w / 2.05, h / 2.05, d / 2.05); return this.add(geo(`r${w.toFixed(2)}${h.toFixed(2)}${d.toFixed(2)}${r.toFixed(2)}`, () => new RoundedBoxGeometry(w, h, d, 2, r)), m, c, x, y + h / 2, z, 1, 1, 1, rx, ry, rz); }
  cyl(m: string, c: string, x: number, y: number, z: number, r: number, h: number, r2 = r, seg = 12, rx = 0, rz = 0) { return this.add(geo(`c${(r2 / Math.max(r, 1e-3)).toFixed(2)}${seg}`, () => new THREE.CylinderGeometry(r2 / Math.max(r, 1e-3), 1, 1, seg)), m, c, x, y + h / 2, z, r, h, r, rx, 0, rz); }
  ball(m: string, c: string, x: number, y: number, z: number, r: number, sy = 1, seg = 10, sx = 1, sz = 1) { return this.add(geo('s' + seg, () => new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.7))), m, c, x, y, z, r * sx, r * sy, r * sz); }
  ico(m: string, c: string, x: number, y: number, z: number, r: number, sy = 1, ry = 0) { return this.add(geo('i', () => { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const k = 0.9 + 0.2 * Math.abs(Math.sin(V.x * 7 + V.y * 5 + V.z * 3)); p.setXYZ(i, V.x * k, V.y * k, V.z * k); } g.computeVertexNormals(); return g; }), m, c, x, y, z, r, r * sy, r, 0, ry, 0); }
  plane(m: string, c: string, x: number, y: number, z: number, w: number, d: number, ry = 0) { return this.add(geo('p', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), m, c, x, y, z, w, 1, d, 0, ry, 0); }
  /** หลังคาจั่ว สันตามแกน x */
  gable(m: string, c: string, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) { return this.add(geo('g', () => { const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]); return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2); }), m, c, x, y, z, w, h, d, 0, ry, 0); }
  /** กล่องอาคาร: UV คิดเป็นเมตร / ขนาดลาย */
  facade(m: string, c: string, x0: number, y: number, z0: number, x1: number, h: number, z1: number, tile: number, seed: number, tileH = tile) {
    const w = x1 - x0, d = z1 - z0, u0 = (seed % 4) / 4, v0 = ((seed >> 3) % 4) / 4, uw = Math.max(1, Math.round(w / tile * 4)) / 4, ud = Math.max(1, Math.round(d / tile * 4)) / 4, vh = Math.max(1, Math.round(h / tileH * 4)) / 4;
    const b = this.buf.get(m) ?? (this.buf.set(m, { p: [], n: [], u: [], c: [], i: [] }), this.buf.get(m)!), C = col(c), q = (a: number[][], n: number[], uu: number) => { const o = b.p.length / 3; a.forEach((v, i) => { V.set(v[0], v[1], v[2]).applyMatrix4(this.base); b.p.push(V.x, V.y, V.z); V.set(n[0], n[1], n[2]).transformDirection(this.base); b.n.push(V.x, V.y, V.z); b.u.push(u0 + (i === 1 || i === 2 ? uu : 0), v0 + (i > 1 ? vh : 0)); b.c.push(C.r, C.g, C.b); }); b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const Y = y + h; q([[x0, y, z1], [x1, y, z1], [x1, Y, z1], [x0, Y, z1]], [0, 0, 1], uw); q([[x1, y, z0], [x0, y, z0], [x0, Y, z0], [x1, Y, z0]], [0, 0, -1], uw); q([[x1, y, z1], [x1, y, z0], [x1, Y, z0], [x1, Y, z1]], [1, 0, 0], ud); q([[x0, y, z0], [x0, y, z1], [x0, Y, z1], [x0, Y, z0]], [-1, 0, 0], ud); return this;
  }
  /** ป้ายสี่เหลี่ยมพร้อม UV เฉพาะส่วน (atlas) หันหน้า ry */
  quad(m: string, c: string, x: number, y: number, z: number, w: number, h: number, ry: number, uv: [number, number, number, number]) {
    const b = this.buf.get(m) ?? (this.buf.set(m, { p: [], n: [], u: [], c: [], i: [] }), this.buf.get(m)!), C = col(c), o = b.p.length / 3, cx = Math.cos(ry), sx = Math.sin(ry); for (const [a, e, u, v] of [[-1, 0, uv[0], uv[1]], [1, 0, uv[2], uv[1]], [1, 1, uv[2], uv[3]], [-1, 1, uv[0], uv[3]]]) { V.set(x + cx * a * w / 2, y + e * h, z - sx * a * w / 2).applyMatrix4(this.base); b.p.push(V.x, V.y, V.z); V.set(sx, 0, cx).transformDirection(this.base); b.n.push(V.x, V.y, V.z); b.u.push(u, v); b.c.push(C.r, C.g, C.b); } b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); return this;
  }
  geometry(m: string) { const b = this.buf.get(m); if (!b) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); return g; }
  build(mats: Record<string, THREE.Material>, o: { cast?: boolean; receive?: boolean } = {}) { const G = new THREE.Group(); for (const m of this.buf.keys()) { const M = mats[m]; if (!M) throw new Error('ไม่มีวัสดุ ' + m); const mesh = new THREE.Mesh(this.geometry(m)!, M); mesh.castShadow = (o.cast ?? true) && !['glow', 'sign', 'road', 'pool'].includes(m); mesh.receiveShadow = o.receive ?? true; G.add(mesh); } return G; }
}
export const disposeGroup = (g: THREE.Object3D) => g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
