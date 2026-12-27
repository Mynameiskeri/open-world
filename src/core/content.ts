/** จุดเดียวที่โหลด JSON ทั้งหมด พร้อมกำกับชนิด */
import type { ActivityDef, Dict, Interior, ObjectDef, PlaceDef, StoryDef } from './types';
import placesJ from '../data/places.json'; import interiorsJ from '../data/interiors.json'; import actsJ from '../data/activities.json';
import objsJ from '../data/objects.json'; import itemsJ from '../data/items.json'; import foodJ from '../data/food.json';
import careersJ from '../data/careers.json'; import carsJ from '../data/vehicles.json'; import traitsJ from '../data/traits.json';
import npcsJ from '../data/npcs.json'; import socialsJ from '../data/socials.json'; import linesJ from '../data/lines.json';
import eventsJ from '../data/events.json'; import workJ from '../data/workevents.json'; import missionsJ from '../data/missions.json'; import storyJ from '../data/story.json';
import { splitBath } from './bath';

export interface ItemDef { name: string; price: number; icon: string; eat?: Dict; shops?: string[]; ing?: boolean; fish?: boolean; sell?: number; tool?: boolean; gift?: number; romance?: number; tag?: string; goods?: boolean; vol?: number }
export interface Recipe { id: string; name: string; skill: number; ing: Dict; hunger: number; fun: number; stress?: number }
export interface CareerLevel { title: string; pay: number; start: number; end: number; req: Dict; fame?: number }
export interface Career { name: string; place: string; icon: string; skill: string; days: number[]; anim: string; tasks: string; levels: CareerLevel[] }
export interface CarDef { name: string; price: number; top: number; accel: number; grip: number; tank: number; use: number; kind: string; desc: string; cargo?: boolean; fame?: number }
export interface Social { label: string; cat: string; icon: string; f: number; r?: number; base?: number; minF?: number; maxF?: number; minR?: number; met?: boolean; once?: string; special?: string; learn?: boolean; trait?: Dict; like?: Dict }
export interface Fx extends Dict<any> { }
export interface EvChoice { label: string; fx: Fx; res: string; skill?: string; risk?: { p: number; fx: Fx; res: string } }
export interface GameEvent { id: string; title: string; text: string; who: string; where?: string; hours?: number[]; w: number; need?: string; phone?: boolean; choices: EvChoice[] }

export const STOPS = placesJ.stops as unknown as [string, [number, number]][];
export const WINS = placesJ.wins as unknown as [string, [number, number]][];
export const PLACES = placesJ.places as unknown as PlaceDef[];
export const ACTS = actsJ as unknown as Dict<ActivityDef>;
export const OBJS = objsJ as unknown as Dict<ObjectDef>;
export const INTERIORS: Dict<Interior> = Object.fromEntries(Object.entries(interiorsJ as unknown as Dict<Interior>).map(([k, I]) => [k, splitBath(I, OBJS)]));
export const ITEMS = itemsJ as unknown as Dict<ItemDef>;
export const RECIPES = foodJ.recipes as unknown as Recipe[];
export const MENUS = foodJ.menus as unknown as Dict<[string, number, Dict][]>;
export const CAREERS = careersJ as unknown as Dict<Career>;
export const CARS = carsJ as unknown as Dict<CarDef>;
export const TRAITS = traitsJ.traits as unknown as Dict<{ name: string; desc: string; opp?: string }>;
export const LIKES = traitsJ.likes as Dict<string>;
export const SKILLS = traitsJ.skills as unknown as Dict<[string, string]>;
export const NEEDS = traitsJ.needs as unknown as Dict<[string, string]>;
export const GOALS = traitsJ.goals as Dict<{ name: string; desc: string; skill: string }>;
export const NPCS = npcsJ as any;
export const SOCIALS = socialsJ as unknown as Dict<Social>;
export const LINES = linesJ as any;
export const EVENTS = eventsJ as unknown as GameEvent[];
export const WORKEVENTS = workJ as unknown as { text: string; choices: EvChoice[] }[];
export const MISSIONS = missionsJ as any;
export const STORY = storyJ as unknown as StoryDef[];

export const STOCKS: Dict<{ name: string; vol: number; drift: number; start: number }> = {
  NATEE: { name: 'เจ้าพระยากรุ๊ป', vol: 0.03, drift: 0.004, start: 120 }, SAILB: { name: 'ปลากระป๋องเรือใบ', vol: 0.02, drift: 0.003, start: 46 },
  MANGO: { name: 'แมงโก้ เอ็นเตอร์เทนเมนต์', vol: 0.07, drift: 0.006, start: 18 }, WAVE: { name: 'คลื่นใหม่มีเดีย', vol: 0.055, drift: 0.005, start: 33 }, SOLAR: { name: 'สยามพลังแดด', vol: 0.04, drift: 0.005, start: 74 },
};
export const BUSINESSES: Dict<{ name: string; price: number; base: number; place: string; food?: boolean; desc: string; icon: string }> = {
  cart: { name: 'รถเข็นลูกชิ้น', price: 9000, base: 420, place: 'nightmarket', desc: 'ลงทุนน้อย ขายหน้าตลาดนัด', icon: 'store' },
  coffee: { name: 'บูธกาแฟริมน้ำ', price: 45000, base: 1700, place: 'beach', desc: 'ฝนตกยอดตก แดดออกยอดพุ่ง', icon: 'coffee' },
  noodleshop: { name: 'ร้านก๋วยเตี๋ยวของตัวเอง', price: 150000, base: 5200, place: 'noodle', food: true, desc: 'ร้านอาหารแรก ฝีมือครัวของคุณมีผล', icon: 'soup' },
  bistro: { name: 'บิสโทรสุขุมวิท', price: 520000, base: 16500, place: 'restaurant', food: true, desc: 'ร้านหรูที่ต้องใช้ชื่อเสียง', icon: 'utensils' },
  clubshare: { name: 'หุ้นส่วน CLUB MANGO', price: 1100000, base: 33000, place: 'club', desc: 'รายได้เหวี่ยงตามคืนและความดัง', icon: 'disc-3' },
};
export const WEATHER: Dict<{ name: string; icon: string }> = { clear: { name: 'ฟ้าใส', icon: 'sun' }, cloudy: { name: 'เมฆมาก', icon: 'cloud' }, rain: { name: 'ฝนตก', icon: 'cloud-rain' }, storm: { name: 'พายุ', icon: 'cloud-lightning' } };
