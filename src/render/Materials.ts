/** วัสดุและลวดลายทั้งหมดวาดด้วยโค้ด ไม่มีไฟล์ภาพภายนอก */
import * as THREE from 'three';
import { seeded } from '../core/util';
const cv = (w: number, h: number, f: (c: CanvasRenderingContext2D) => void) => { const e = document.createElement('canvas'); e.width = w; e.height = h; const c = e.getContext('2d')!; f(c); return e; };
const tex = (e: HTMLCanvasElement, srgb = true) => { const t = new THREE.CanvasTexture(e); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const LIT = ['#ffd9a0', '#ffe9c4', '#ffcf87', '#d8ecff', '#ffc27a'];
export function facadeTex(kind: string): [THREE.Texture, THREE.Texture] {
  const r = seeded(kind.length * 91 + kind.charCodeAt(0)), S = 512, U = 128;
  const paint = (lit: boolean) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = lit ? '#000' : '#fff'; c.fillRect(0, 0, S, S);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const X = x * U, Y = y * U, on = r() < (kind === 'glass' ? 0.4 : kind === 'metal' ? 0.25 : 0.42), L = LIT[Math.floor(r() * LIT.length)], k = r();
      const win = (a: number, b: number, w: number, h: number) => { if (lit) { if (on) { c.fillStyle = L; c.globalAlpha = 0.55 + k * 0.45; c.fillRect(X + a, Y + b, w, h); c.globalAlpha = 0.35; c.fillStyle = '#000'; if (k > 0.5) c.fillRect(X + a, Y + b, w * 0.35, h); c.globalAlpha = 1; } return; } const g = c.createLinearGradient(0, Y + b, 0, Y + b + h); g.addColorStop(0, '#6d93a3'); g.addColorStop(0.5, '#3f5f6e'); g.addColorStop(1, '#2b4350'); c.fillStyle = g; c.fillRect(X + a, Y + b, w, h); c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(X + a, Y + b + h * 0.7); c.lineTo(X + a + w * 0.6, Y + b); c.lineTo(X + a + w * 0.85, Y + b); c.lineTo(X + a, Y + b + h); c.fill(); };
      const line = (s: string, a: number, b: number, w: number, h: number) => { if (!lit) { c.fillStyle = s; c.fillRect(X + a, Y + b, w, h); } };
      if (kind === 'glass') { win(3, 3, U - 6, U - 26); line('#c9d2d2', 0, U - 24, U, 24); line('#8fa0a4', 0, 0, 3, U); line('#8fa0a4', U / 2 - 1, 0, 3, U); }
      else if (kind === 'apt') { line('#e9e5dc', 0, U - 10, U, 10); win(20, 24, 40, 62); win(66, 24, 40, 62); line('#b9b4a8', 14, 88, 98, 5); line('#a9a498', 14, 94, 3, 26); for (let i = 0; i < 9; i++) line('#8d897f', 18 + i * 11, 94, 2, 24); line('#d9d5ca', 14, 118, 98, 4); if (k > 0.45) { line('#d6d2c8', 88, 98, 26, 18); line('#8b8b86', 92, 101, 13, 12); } }
      else if (kind === 'shop') { line('#ece6d8', 0, 0, U, 8); line('#cfc6b4', 0, 8, U, 3); for (const a of [16, 70]) { win(a, 34, 42, 66); line('#7d9a8a', a - 9, 32, 9, 70); line('#7d9a8a', a + 42, 32, 9, 70); for (let i = 0; i < 8; i++) { line('#6a8576', a - 8, 36 + i * 8, 7, 2); line('#6a8576', a + 43, 36 + i * 8, 7, 2); } line('#f6f1e6', a - 4, 26, 50, 6); } line('#dbd2c0', 0, 108, U, 5); }
      else if (kind === 'metal') { for (let i = 0; i < 16; i++) line(i % 2 ? '#dcdcd6' : '#f8f8f4', i * 8, 0, 8, U); if (y % 2 === 0) win(14, 30, 100, 34); line('#b8b8b0', 0, U - 4, U, 4); }
      else if (kind === 'house') { for (let i = 0; i < 12; i++) line('#d9d2c4', 0, i * 10.7, U, 1.6); }
      else if (kind === 'store') { line('#d8d2c6', 0, 0, U, 20); if (x % 4 === 1) { win(20, 24, 40, U - 24); win(66, 24, 40, U - 24); line('#e8e4da', 60, 20, 6, U); line('#c9b27a', 56, 70, 3, 18); line('#c9b27a', 68, 70, 3, 18); } else { win(6, 26, U - 12, U - 48); if (!lit) { c.globalAlpha = 0.5; for (let i = 0; i < 5; i++) line(['#e88f6d', '#f0c14b', '#8fc0a8', '#d8d0c0', '#b7647a'][Math.floor(r() * 5)], 14 + i * 21, 70 + r() * 10, 15, 24); c.globalAlpha = 1; } line('#8a8478', 0, U - 20, U, 20); } }
    }
  };
  const a = cv(S, S, paint(false)); const r2 = r; void r2; return [tex(a), tex(cv(S, S, paint(true)))];
}
/** ป้ายชื่อทุกแบบในเมืองวาดลงภาพเดียว ช่องละชื่อ */
export class SignAtlas {
  tex: THREE.Texture; private map = new Map<string, number>(); private C = 6; private R: number;
  constructor(names: string[]) {
    const all = [...new Set(names)], cw = 341, ch = 64, bg = ['#c8452f', '#1f5d57', '#ffc145', '#f4efe4', '#2b2f3a', '#b6465f', '#2f6f9a', '#e88f3a']; this.R = Math.max(1, Math.ceil(all.length / this.C));
    this.tex = tex(cv(cw * this.C, ch * this.R, c => { c.textAlign = 'center'; c.textBaseline = 'middle'; all.forEach((n, i) => { this.map.set(n, i); const x = (i % this.C) * cw, y = Math.floor(i / this.C) * ch, st = n.startsWith('สถานี'), b = st ? '#1f4a44' : n.startsWith('ปิดถนน') ? '#c8452f' : n.startsWith('ห้องน้ำ') ? '#2f8fa8' : n.startsWith('7-TEN') ? '#f7f4ea' : n.startsWith('CK') ? '#2458a8' : n.startsWith('สน.') ? '#6a5436' : bg[(i * 5 + 1) % bg.length], light = ['#ffc145', '#f4efe4', '#f7f4ea'].includes(b), ink = n.startsWith('7-TEN') ? '#c84a1e' : light ? '#1d2b29' : '#fff3d6'; c.fillStyle = b; c.fillRect(x, y, cw, ch); c.strokeStyle = ink; c.lineWidth = 2; c.strokeRect(x + 4, y + 4, cw - 8, ch - 8); c.fillStyle = ink; let s = 34; do { c.font = `600 ${s}px Mitr, sans-serif`; s -= 2; } while (c.measureText(n).width > cw - 26 && s > 12); c.fillText(n, x + cw / 2, y + ch / 2 + 2); }); }));
  }
  uv(name: string): [number, number, number, number] { const i = this.map.get(name) ?? 0, a = 1 / this.C, b = 1 / this.R, x = (i % this.C) * a, y = 1 - (Math.floor(i / this.C) + 1) * b; return [x + 0.001, y + 0.0005, x + a - 0.001, y + b - 0.0005]; }
}
export type Mats = Record<string, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>;
/** ตำแหน่งผู้เล่นสำหรับทำให้กันสาด/ป้าย/กำแพงที่บังกล้องโปร่ง: x=ระยะจากกล้อง y=ความสูงเท้า z=เปิดใช้ */
export const CUT = { value: new THREE.Vector3(0, 0, 0) }, RES = { value: new THREE.Vector2(1, 1) };
export function cutaway(m: THREE.Material) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms.uCut = CUT; s.uniforms.uRes = RES;
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vCut;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 cw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ncw=instanceMatrix*cw;\n#endif\nvCut=vec2(-mvPosition.z,(modelMatrix*cw).y);}');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vCut;uniform vec3 uCut;uniform vec2 uRes;\nvoid main() {\nif(uCut.z>.5&&vCut.x<uCut.x-.7&&vCut.y>uCut.y+1.9){float hi=step(uCut.y+5.,vCut.y)*step(vCut.y,cameraPosition.y+.5);float cq=length((gl_FragCoord.xy/uRes-.5)*vec2(uRes.x/uRes.y,1.));if(fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.0058))))>max(hi>.5?.04:.12,smoothstep(.2+.5*hi,.34+.6*hi,cq)))discard;}'); }; m.customProgramCacheKey = () => 'cut' + old.toString().length;
}
export function makeMaterials(names: string[]): { mats: Mats; signs: SignAtlas; setNight: (n: number, wet: number) => void } {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o }), mats: Mats = {}, signs = new SignAtlas(names);
  const noise = (a: number, b: number, sp: number, sz = 256) => tex(cv(sz, sz, c => { const r = seeded(sz + a), d = c.createImageData(sz, sz); for (let i = 0; i < d.data.length; i += 4) { const v = a + (r() - 0.5) * b; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } c.putImageData(d, 0, 0); for (let i = 0; i < sp; i++) { c.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.07})`; c.beginPath(); c.ellipse(r() * sz, r() * sz, 6 + r() * 34, 4 + r() * 20, r() * 3, 0, 7); c.fill(); } }));
  mats.plain = std({}); mats.gloss = std({ roughness: 0.28, metalness: 0.12, envMapIntensity: 1.1 }); mats.metal = std({ roughness: 0.38, metalness: 0.75 }); mats.window = std({ roughness: 0.08, metalness: 0.4, emissive: '#ffcf8a', emissiveIntensity: 0 }); mats.leaf = std({ roughness: 0.9, side: THREE.DoubleSide }); mats.fabric = std({ roughness: 1 });
  mats.glow = new THREE.MeshBasicMaterial({ vertexColors: true }); mats.sign = std({ map: signs.tex, emissive: '#ffffff', emissiveMap: signs.tex, emissiveIntensity: 0, roughness: 0.6 });
  for (const k of ['glass', 'apt', 'shop', 'metal', 'house', 'store']) { const [m, e] = facadeTex(k); mats['f_' + k] = std({ map: m, emissiveMap: e, emissive: '#ffffff', emissiveIntensity: 0, roughness: k === 'glass' ? 0.22 : 0.88, metalness: k === 'glass' ? 0.35 : 0 }); }
  const road = noise(205, 34, 90);  mats.road = std({ map: road, roughness: 0.93 }); const grass = noise(222, 60, 140); grass.repeat.set(1, 1); mats.grass = std({ map: grass, roughness: 1 }); const sand = noise(238, 22, 60); mats.sand = std({ map: sand, roughness: 1 });
  mats.pave = std({ map: tex(cv(256, 256, c => { const r = seeded(5); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 226 + r() * 26; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x * 32, y * 32, 32, 32); c.strokeStyle = 'rgba(80,80,80,.28)'; c.strokeRect(x * 32 + 0.5, y * 32 + 0.5, 32, 32); } })), roughness: 0.92 });
  mats.wood = std({ map: tex(cv(512, 512, c => { const r = seeded(9); for (let y = 0; y < 8; y++) for (let x = -1; x < 3; x++) { const o = (y % 2) * 120 + x * 240, v = 205 + r() * 48; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(o, y * 64, 240, 64); c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 2; c.strokeRect(o, y * 64, 240, 64); for (let i = 0; i < 7; i++) { c.strokeStyle = `rgba(0,0,0,${0.04 + r() * 0.06})`; c.beginPath(); const yy = y * 64 + r() * 64; c.moveTo(o, yy); c.bezierCurveTo(o + 80, yy + 6, o + 160, yy - 6, o + 240, yy); c.stroke(); } } })), roughness: 0.55 });
  mats.tile = std({ map: tex(cv(256, 256, c => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = (x + y) % 2 ? '#f6f6f2' : '#dcdcd6'; c.fillRect(x * 64, y * 64, 64, 64); c.strokeStyle = 'rgba(0,0,0,.16)'; c.strokeRect(x * 64, y * 64, 64, 64); } })), roughness: 0.32 });
  mats.pool = new THREE.MeshBasicMaterial({ map: tex(cv(128, 128, c => { const g = c.createRadialGradient(64, 64, 2, 64, 64, 62); g.addColorStop(0, 'rgba(255,214,150,.95)'); g.addColorStop(0.45, 'rgba(255,196,120,.38)'); g.addColorStop(1, 'rgba(255,180,90,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); })), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const k in mats) mats[k].name = k;
  return { mats, signs, setNight: (n, wet) => { for (const k in mats) if (k.startsWith('f_')) (mats[k] as THREE.MeshStandardMaterial).emissiveIntensity = n * (k === 'f_store' ? 1.25 : 0.95); (mats.sign as THREE.MeshStandardMaterial).emissiveIntensity = n * 0.75; (mats.window as THREE.MeshStandardMaterial).emissiveIntensity = n * 0.8; (mats.glow as THREE.MeshBasicMaterial).color.setScalar(0.75 + n * 0.9); (mats.pool as THREE.MeshBasicMaterial).opacity = n * 0.62; const r = mats.road as THREE.MeshStandardMaterial; r.roughness = 0.93 - wet * 0.68; r.color.setScalar(1 - wet * 0.35); (mats.pave as THREE.MeshStandardMaterial).roughness = 0.92 - wet * 0.45; } };
}
