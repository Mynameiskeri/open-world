import type { Game } from '../core/Game';
/** time = นาทีในเกมนับจากวันจันทร์ 00:00 ของวันแรก; 1 วินาทีจริง = 1 นาทีเกมที่ความเร็ว 1× */
export class TimeManager {
  speed = 1;
  constructor(private g: Game) {}
  get day() { return Math.floor(this.g.s.time / 1440); }
  get hour() { return (this.g.s.time % 1440) / 60; }
  get dow() { return (this.day + 1) % 7; }
  get night() { return this.hour < 5.5 || this.hour >= 19.5; }
  advance(m: number) {
    const s = this.g.s, a = s.time; s.time += m; const b = s.time;
    if (Math.floor(a / 10) !== Math.floor(b / 10)) this.g.bus.emit('minute10', b);
    if (Math.floor(a / 60) !== Math.floor(b / 60)) this.g.bus.emit('hour', Math.floor(this.hour));
    if (Math.floor(a / 1440) !== Math.floor(b / 1440)) this.g.bus.emit('day', this.day);
  }
}
