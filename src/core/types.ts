/** ชนิดข้อมูลกลางของเกม — ทุกอย่างใน GameState ต้องเป็น JSON ล้วนเพื่อให้เซฟได้ตรง ๆ */
export type Dict<T = number> = Record<string, T>;
export type NeedId = 'hunger' | 'energy' | 'hygiene' | 'bladder' | 'social' | 'fun' | 'comfort' | 'stress';

export interface Look {
  hair: string; hairC: string; skin: string; eyeC: string;
  top: string; topC: string; bottom: string; botC: string; shoeC: string;
  acc: string; beard?: boolean;
  height: number; build: number; faceW: number; eye: number; nose: number;
}
export interface Furn { id: string; x: number; z: number; r: number }
export interface OwnedCar { uid: string; model: string; color: string; x: number; z: number; yaw: number; fuel: number; tune: number; dmg: number }
export interface Player {
  name: string; gender: 'm' | 'f' | 'x'; age: number; look: Look; traits: string[]; goal: string;
  needs: Record<NeedId, number>; happiness: number; health: number; drunk: number;
  skills: Dict; inv: Dict; money: number;
  place: string | null; x: number; z: number; yaw: number;
  job: { id: string; level: number; perf: number; missed: number; since: number; lastDay: number } | null;
  home: string; owned: string[]; cars: OwnedCar[]; furn: Dict<Furn[]>;
  rep: number; fame: number; wardrobe: string[];
  loan: number; stocks: Dict; biz: Dict<{ level: number; price: number; ads: number; boost: number; hist: number[] }>;
}
export interface NpcAct { type: string; label: string; until: number }
export interface Travel { path: [number, number][]; i: number; mode: 'walk' | 'car'; dest: string }
export interface Npc {
  id: string; name: string; g: 'm' | 'f'; age: number; bio: string; look: Look;
  job: { title: string; place: string; start: number; end: number; days: number[] } | null;
  home: string; traits: string[]; likes: string[]; dislikes: string[];
  needs: { hunger: number; energy: number; social: number; fun: number; hygiene: number };
  mood: number; carC: string; kid?: boolean; born?: number;
  place: string | null; x: number; z: number; yaw: number;
  act: NpcAct; travel: Travel | null; lastWork: number;
}
export interface Memory { d: number; k: string; w: number }
export interface Rel {
  f: number; r: number; met: boolean; dating?: boolean; married?: boolean; family?: boolean;
  known: string[]; mem: Memory[]; bore: Dict; last: number; anger: number;
}
export interface Appt { id: number; npc: string; place: string; time: number; kind: 'hang' | 'date'; state: 'wait' | 'done' | 'missed' }
export interface Mission { id: string; kind: 'story' | 'goal' | 'wish' | 'favor'; title: string; desc: string; m: string; n: number; base: number; money: number; happy: number; npc?: string; item?: string; due?: number }
export interface Gig { id: number; from: string; to: string; pay: number; due: number; picked: boolean; what: string }
export interface Msg { t: number; from: string; text: string; read: boolean }
export interface GameState {
  v: number; seed: number; time: number; player: Player; npcs: Npc[]; rels: Dict<Rel>; npcRels: Dict<{ f: number; r: number; dating?: boolean; tag?: string }>;
  weather: { kind: WeatherKind; until: number; temp: number; next: WeatherKind };
  stats: Dict; visited: string[]; appts: Appt[]; missions: Mission[]; doneMissions: string[]; storyIdx: number; goalIdx: number;
  gig: Gig | null; gigOffers: Gig[]; msgs: Msg[]; news: { t: number; text: string }[]; ledger: { t: number; text: string; amt: number }[];
  market: { stocks: Dict<number[]>; goods: Dict<{ buy: number; sell: number }> };
  bills: { rent: number; util: number; loan: number; overdue: number; next: number };
  later: { t: number; npc: string; p: number; money: number; ok: string; no: string; norel: number }[];
  counters: { id: number; lastEvent: number; lastDay: number }; festival: { day: number; place: string } | null;
  settings: { sound: boolean; music: boolean; quality: number; autonomy: boolean };
}
export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm';

export interface ActivityDef {
  label: string; icon: string; mins: number; need?: Dict; skill?: [string, number]; cost?: number; anim: string; ff?: number;
  start?: string; done?: string; consume?: string; minSkill?: [string, number]; untilNeed?: string; cat?: string;
}
export interface ObjectDef { name: string; model: string; tier?: number; size: [number, number]; use: string; dist?: number; seat?: boolean; solid?: boolean; staff?: boolean; acts: string[]; homeActs?: string[]; price?: number; cat?: string }
/** วัตถุที่วางอยู่จริงในโลก (ในอาคารหรือกลางแจ้ง) */
export interface WorldObj { uid: string; type: string; def: ObjectDef; x: number; z: number; r: number; outdoor: boolean }
export interface PlaceDef {
  id: string; name: string; type: string; tpl?: string; block?: [number, number]; side?: 'N' | 'S'; lot?: number; span?: number;
  at?: [number, number]; size?: [number, number]; open?: number; close?: number; outdoor?: boolean; area?: number[]; entry?: [number, number];
  home?: { rent: number; price: number; desc: string };
}
export interface Place extends PlaceDef { door: [number, number]; box: Box | null; face: 1 | -1; district: string; npcHome?: boolean }
export interface Box { x0: number; z0: number; x1: number; z1: number; h: number }
