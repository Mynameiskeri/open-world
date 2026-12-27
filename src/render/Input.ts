/** แป้นพิมพ์ เมาส์ และทัช → เจตนาของผู้เล่น (ไม่มีกติกาเกมอยู่ในนี้) */
export type KeyFn = (key: string) => void;
export class Input {
  keys = new Set<string>(); stick = { x: 0, y: 0 }; touchGas = 0; touchBrake = false; touchRun = false; mouseFire = false; touchFire = false; fireNew = false; combat: () => boolean = () => false; hover: { x: number; y: number } | null = null;
  onTap: (x: number, y: number, touch: boolean) => void = () => {}; onOrbit: (dx: number, dy: number) => void = () => {}; onZoom: (k: number) => void = () => {}; onKey: KeyFn = () => {};
  private ptr = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; moved: boolean }>(); private pinch = 0;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => { const t = e.target as HTMLElement; if (t.matches?.('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && !t.closest?.('[data-ui]')) e.preventDefault(); if (!e.repeat) { if (k === 'KeyR') this.fireNew = true; this.keys.add(k); this.onKey(k); } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.ptr.clear(); this.mouseFire = this.touchFire = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 2 && this.combat()) { this.mouseFire = true; this.fireNew = true; return; } try { el.setPointerCapture(e.pointerId); } catch { /* ตัวชี้ถูกปล่อยไปแล้ว */ } (document.activeElement as HTMLElement | null)?.blur?.(); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false }); if (this.ptr.size === 2) this.pinch = this.gap(); });
    el.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') this.hover = { x: e.clientX, y: e.clientY }; const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (!p.moved && Math.hypot(p.x - p.sx, p.y - p.sy) > (e.pointerType === 'mouse' ? 5 : 10)) p.moved = true;
      if (this.ptr.size === 2) { const g = this.gap(); if (this.pinch > 0) this.onZoom(this.pinch / g); this.pinch = g; for (const q of this.ptr.values()) q.moved = true; } if (p.moved) this.onOrbit(dx / (this.ptr.size > 1 ? 2 : 1), dy / (this.ptr.size > 1 ? 2 : 1));
    });
    const up = (e: PointerEvent, ok: boolean) => { if (e.pointerType === 'mouse' && e.button === 2) { this.mouseFire = false; return; } const p = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId); this.pinch = 0; if (ok && p && !p.moved && performance.now() - p.t < 600) this.onTap(e.clientX, e.clientY, e.pointerType !== 'mouse'); };
    el.addEventListener('pointerup', e => up(e, true)); el.addEventListener('pointercancel', e => up(e, false)); el.addEventListener('pointerleave', () => { this.hover = null; });
    el.addEventListener('wheel', e => { e.preventDefault(); this.onZoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); }, { passive: false });
  }
  private gap() { const [a, b] = [...this.ptr.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); }
  get dragging() { for (const p of this.ptr.values()) if (p.moved) return true; return false; }
  has(...k: string[]) { return k.some(x => this.keys.has(x)); }
  get x() { return (this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0) + this.stick.x; }
  get y() { return (this.has('KeyW', 'ArrowUp') ? 1 : 0) - (this.has('KeyS', 'ArrowDown') ? 1 : 0) + this.stick.y; }
  get fire() { return this.has('KeyR') || this.mouseFire || this.touchFire; }
  get run() { return this.has('ShiftLeft', 'ShiftRight') || this.touchRun || Math.hypot(this.stick.x, this.stick.y) > 0.92; }
}
