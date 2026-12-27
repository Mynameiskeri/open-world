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
export interface OwnedCar { hot?: boolean; mission?: boolean; uid: string; model: string; color: string; x: number; z: number; yaw: number; fuel: number; tune: number; dmg: number }
export interface Player {
  name: string; gender: 'm' | 'f' | 'x'; age: number; look: Look; traits: string[]; goal: string;
  needs: Record<NeedId, number>; happiness: number; health: number; hp: number; armor: number; drunk: number;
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
export interface Guest { name: string; kind: string; look: number; nights: number; mood: number; ask: { k: string; until: number } | null; pay: number; chats: number }
export interface HotelRoom { lv: number; theme: string; dirt: number; guest: Guest | null }
/** เกสต์เฮาส์ของผู้เล่น (ไม่มีจนกว่าจะเซ้ง) */
export interface Hotel { open: boolean; tier: number; maid: boolean; stars: number[]; rooms: HotelRoom[]; earned: number; served: number }
export interface GameState {
  hotel?: Hotel; god?: boolean; cheated?: boolean;
  v: number; seed: number; time: number; player: Player; npcs: Npc[]; rels: Dict<Rel>; npcRels: Dict<{ f: number; r: number; dating?: boolean; tag?: string }>;
  weather: { kind: WeatherKind; until: number; temp: number; next: WeatherKind };
  stats: Dict; visited: string[]; appts: Appt[]; missions: Mission[]; doneMissions: string[]; storyIdx: number; goalIdx: number; story: { step: number; on: boolean; t: number; base: number }; zones: string[]; wanted: number; heat: number; weapons: Dict; weapon: string; taken: string[]; busted: number; wasted: number;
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
export interface WorldObj { uid: string; type: string; def: ObjectDef; x: number; z: number; r: number; outdoor: boolean; ref?: string }
/** ห้องน้ำที่ต่อออกไปด้านข้าง: side = ซ้าย/ขวา, z0..z0+len = ช่วงตามแนวลึก */
export interface Bath { side: number; z0: number; len: number; showers: number }
export interface Interior { bath?: Bath; w: number; d: number; wall: string; floor: string; light?: string; objects: [string, number, number, number][] }
export interface PlaceDef {
  id: string; name: string; type: string; tpl?: string; near?: [number, number]; w?: number; d?: number; h?: number; yard?: boolean; secret?: boolean;
  open?: number; close?: number; outdoor?: boolean; area?: number[]; entry?: [number, number]; home?: { rent: number; price: number; desc: string };
}
/** yaw = ทิศที่หน้าอาคารหันไป */
export interface Place extends PlaceDef { door: [number, number]; box: Box | null; yaw: number; district: string; npcHome?: boolean; gen?: { kind: string; seed: number; st: string }; seed?: number; landmark?: string }
/** กล่องหมุนได้: กว้างตามแกนข้าง ลึกตามแกนหน้า */
export interface Box { cx: number; cz: number; w: number; d: number; rot: number; h: number }
export type StepKind = 'talk' | 'go' | 'enter' | 'steal' | 'deliver' | 'fight' | 'chase' | 'lose' | 'act' | 'stat' | 'money' | 'wanted' | 'buyhome' | 'furnish' | 'smash';
export interface StoryStep { k: StepKind; text: string; at?: string; pos?: [number, number]; n?: number; who?: string; act?: string; stat?: string; time?: number; model?: string; say?: [string, string][]; weapon?: string; hp?: number; r?: number }
export interface StoryDef { id: string; ch: string; title: string; giver: string; at: string; intro: [string, string][]; steps: StoryStep[]; done: [string, string][]; money: number; rep?: number; fame?: number; unlock?: string; item?: string; weapon?: string; need?: { hour?: [number, number] } }
