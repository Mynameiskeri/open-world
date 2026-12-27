/** ช่องทางเดียวที่ systems ใช้บอก ui/render ว่าเกิดอะไรขึ้น */
export interface Choice { label: string; icon?: string; hint?: string; disabled?: boolean; fn: () => void }
export interface Dialog { title: string; text: string; choices: Choice[]; npc?: string; icon?: string; speaker?: string }
export interface Events {
  toast: { text: string; icon?: string; tone?: 'good' | 'bad' | 'info' };
  dialog: Dialog;
  open: { what: string; arg?: string };
  money: number; stat: { key: string; n: number };
  day: number; hour: number; minute10: number;
  enter: string; exit: string; sfx: string;
  speech: { who: string; text: string }; float: { text: string; tone: 'good' | 'bad' };
  actionStart: void; actionEnd: void; furniture: void; look: void; rel: string; load: void; weather: void;
  ride: { kind: string; dest: string }; race: void; carsChanged: void; collapse: string; phone: void;
  home: string; gate: string; unlock: string; wanted: number; weapon: string; hurt: number; story: void; banner: { title: string; sub: string; tone: 'good' | 'bad' | 'info' };
}
type Fn<T> = (v: T) => void;
export class EventBus {
  private m = new Map<string, Fn<any>[]>();
  on<K extends keyof Events>(k: K, f: Fn<Events[K]>) { (this.m.get(k) ?? this.m.set(k, []).get(k)!).push(f); }
  emit<K extends keyof Events>(k: K, v: Events[K]) { for (const f of this.m.get(k) ?? []) f(v); }
}
