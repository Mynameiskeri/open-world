import './style.css';
import { Game } from './core/Game';
import { Sound } from './audio/Audio';
import { View } from './render/View';
import { installPanels } from './ui/Panels';
import { installPhone } from './ui/Phone';
import { installStart } from './ui/Start';
import { missingIcons } from './ui/dom';
import { UI } from './ui/UI';

async function boot() {
  const boot = document.getElementById('boot')!, q = new URLSearchParams(location.search);
  // ป้ายร้านวาดลง texture ครั้งเดียว จึงต้องรอฟอนต์ก่อน (ถ้าโหลดไม่ได้ใช้ฟอนต์ระบบ)
  await Promise.race([Promise.all([document.fonts.load('600 48px Mitr', 'กา A'), document.fonts.load('400 16px Anuphan', 'กา A')]), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  let g: Game, v: View; try { g = new Game(); v = new View(g, document.getElementById('c') as HTMLCanvasElement, q.has('q') ? +q.get('q')! : matchMedia('(pointer: coarse)').matches ? 1 : 2); } catch (e) { console.error(e); boot.innerHTML = '<p>เครื่องหรือเบราว์เซอร์นี้เปิด WebGL ไม่ได้ ลองเปิดการเร่งความเร็วฮาร์ดแวร์ หรือใช้เบราว์เซอร์อื่น</p>'; return; } if (q.has('q')) v.autoQ = false;
  const snd = new Sound(g, v), ui = new UI(g, v, snd); installPanels(ui); installPhone(ui); installStart(ui);
  v.input.onKey = k => {
    if (v.mode !== 'play') { return; } if (ui.dialogOpen) { const n = +k.replace('Digit', ''); if (n) ui.acts.dlg(String(n - 1), ui.root); return; } const drive = !!g.vehicles.driving, P = ui.panel;
    if (k === 'Escape') { if (ui.menuOpen) ui.menu(null); else if (P) ui.close(); else if (ui.buildOn()) ui.acts.bdone('', ui.root); else ui.acts.app('settings', ui.root); return; } if (ui.menuOpen && (k === 'ArrowDown' || k === 'ArrowUp')) { ui.menuNav(k === 'ArrowDown' ? 1 : -1); return; }
    if (P) { if (P.id === 'timing' && k === 'Space') ui.acts.hit('', ui.root); if ((k === 'KeyP' && P.id === 'phone') || (k === 'KeyM' && P.id === 'map') || (k === 'KeyI' && P.id === 'bag')) ui.close(); return; } if (ui.buildOn()) { if (k === 'KeyR') ui.acts.brot('', ui.root); return; }
    switch (k) { case 'KeyE': if (ui.menuOpen) ui.menu(null); else ui.interact(); break; case 'KeyF': if (drive) g.vehicles.exit(); else { const h = g.vehicles.nearAny(4.4); if (h) g.vehicles.take(h); } break; case 'KeyQ': g.combat.cycle(1); break; case 'KeyH': if (drive) snd.play('honk'); break; case 'KeyT': ui.acts.app('ride', ui.root); break; case 'KeyV': v.toggleFree(); break; case 'KeyM': ui.acts.map('', ui.root); break; case 'KeyP': ui.acts.phone('', ui.root); break; case 'KeyI': ui.acts.bag('', ui.root); break; case 'Space': if (!drive) ui.speed(0); break; case 'Digit1': ui.speed(1); break; case 'Digit2': ui.speed(3); break; case 'Digit3': case 'Digit4': ui.speed(8); break; }
  };
  const save = () => { if (g.started && v.mode === 'play') g.save.auto(); }; addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); g.pauses.add('hidden'); } else g.pauses.delete('hidden'); });
  let last = performance.now(), stop = false; const frame = (now: number) => { if (stop) return; const dt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000)); last = now; const m = v.mode === 'play' ? g.update(dt) : 0; v.render(dt, m); ui.tick(dt); snd.update(dt); requestAnimationFrame(frame); }; requestAnimationFrame(frame); boot.classList.add('off'); setTimeout(() => boot.remove(), 700);
  if (q.has('debug')) (window as any).G = { g, v, ui, snd, missingIcons };
  v.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop = true; save(); ui.toast('การ์ดจอหยุดทำงาน เกมบันทึกให้แล้ว โหลดหน้าใหม่ได้เลย', 'circle-alert', 'bad'); });
}
void boot();
