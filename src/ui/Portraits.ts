/** ถ่ายรูปหน้าตัวละครจากโมเดลจริง ใช้ใน HUD รายชื่อ และหน้าคุย */
import * as THREE from 'three';
import type { Look } from '../core/types';
import { Character } from '../render/Character';
export class Portraits {
  private sc = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(24, 1, 0.1, 10); private rt = new THREE.WebGLRenderTarget(160, 160, { samples: 4 }); private cache = new Map<string, string>(); private buf = new Uint8Array(160 * 160 * 4); private cv = document.createElement('canvas');
  constructor(private r: THREE.WebGLRenderer) { this.cv.width = this.cv.height = 160; const s = new THREE.DirectionalLight('#fff2dc', 2.6); s.position.set(1.5, 2.5, 3); const b = new THREE.DirectionalLight('#7fd0c8', 1.6); b.position.set(-2, 1.5, -1); this.sc.add(s, b, new THREE.HemisphereLight('#fff', '#8a7a6a', 1.5)); this.rt.texture.colorSpace = THREE.SRGBColorSpace; }
  get(look: Look): string {
    const k = JSON.stringify(look), c = this.cache.get(k); if (c) return c; const ch = new Character(look); ch.anim = 'idle'; for (let i = 0; i < 20; i++) ch.update(0.1); ch.root.rotation.y = 0.28; this.sc.add(ch.root); const y = 1.58 * look.height; this.cam.position.set(0, y + 0.02, 1.45); this.cam.lookAt(0, y - 0.03, 0);
    const old = this.r.getRenderTarget(), tm = this.r.toneMapping, sh = this.r.shadowMap.enabled; this.r.toneMapping = THREE.NoToneMapping; this.sc.background = new THREE.Color(['#e9b872', '#6fb3a6', '#e58a72', '#8fa9c9', '#c99ab0'][(k.length * 7 + k.charCodeAt(20)) % 5]); this.r.setRenderTarget(this.rt); this.r.clear(); this.r.render(this.sc, this.cam); this.r.readRenderTargetPixels(this.rt, 0, 0, 160, 160, this.buf); this.r.setRenderTarget(old); this.r.toneMapping = tm; this.r.shadowMap.enabled = sh; ch.dispose();
    const x = this.cv.getContext('2d')!, d = x.createImageData(160, 160), g = (v: number) => v; for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) { const a = ((159 - j) * 160 + i) * 4, b = (j * 160 + i) * 4; d.data[b] = g(this.buf[a]); d.data[b + 1] = g(this.buf[a + 1]); d.data[b + 2] = g(this.buf[a + 2]); d.data[b + 3] = 255; } x.putImageData(d, 0, 0); const u = this.cv.toDataURL('image/jpeg', 0.86); if (this.cache.size > 160) this.cache.clear(); this.cache.set(k, u); return u;
  }
}
