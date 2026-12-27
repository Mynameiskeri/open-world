import type { Game } from '../core/Game';
import type { WeatherKind } from '../core/types';
import { rand } from '../core/util';
const NEXT: Record<WeatherKind, [WeatherKind, number][]> = {
  clear: [['clear', 4], ['cloudy', 4]], cloudy: [['clear', 4], ['rain', 3], ['cloudy', 1]], rain: [['cloudy', 4], ['storm', 1.4], ['clear', 1]], storm: [['rain', 3], ['cloudy', 1]],
};
export class WeatherManager {
  constructor(private g: Game) { g.bus.on('minute10', () => this.tick()); }
  static roll(k: WeatherKind): WeatherKind { const o = NEXT[k]; let t = rand(o.reduce((a, b) => a + b[1], 0)); for (const [n, w] of o) if ((t -= w) < 0) return n; return 'clear'; }
  get wet() { const k = this.g.s.weather.kind; return k === 'rain' || k === 'storm'; }
  private tick() {
    const w = this.g.s.weather;
    if (this.g.s.time > w.until) { const was = this.wet; w.kind = w.next; w.next = WeatherManager.roll(w.kind); w.until = this.g.s.time + rand(140, 420) * (w.kind === 'storm' ? 0.5 : 1); this.g.bus.emit('weather', undefined);
      if (this.wet && !was) this.g.bus.emit('toast', { text: 'ฝนเริ่มตกแล้ว ถนนลื่น หาดและสวนเงียบลง', icon: 'cloud-rain' }); }
    const h = this.g.time.hour, base = 29 + Math.sin((h - 9) / 24 * Math.PI * 2) * 4; w.temp = Math.round(base - (this.wet ? 4 : 0));
  }
}
