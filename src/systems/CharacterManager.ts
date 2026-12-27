import { GOALS, INTERIORS, SKILLS } from '../core/content';
import type { Game } from '../core/Game';
import type { Look, Player } from '../core/types';
import { clamp } from '../core/util';
export const SKINS = ['#f6d3b3', '#e8b88f', '#d29a6c', '#b47a4e', '#8d5a38', '#5f3b26'];
export const HAIRS: Record<string, string> = { short: 'สั้น', side: 'แสกข้าง', undercut: 'อันเดอร์คัต', messy: 'ยุ่งนิด ๆ', curly: 'หยิก', bald: 'โกน', bob: 'บ๊อบ', long: 'ยาว', pony: 'หางม้า', bun: 'มวย' };
export const HAIR_COLORS = ['#17120f', '#3b2a20', '#6b3a2a', '#a86b3c', '#d8b26a', '#d8d2c4', '#e2557a', '#4f7fae'];
export const TOPS: Record<string, string> = { tee: 'เสื้อยืด', shirt: 'เชิ้ต', tank: 'เสื้อกล้าม', hoodie: 'ฮู้ด', jacket: 'แจ็กเก็ต', dress: 'เดรส', polo: 'โปโล', hawaii: 'ฮาวาย', suit: 'สูท', football: 'เสื้อบอล', varsity: 'วาร์ซิตี้', thaisilk: 'ผ้าไหมไทย' };
export const BOTTOMS: Record<string, string> = { pants: 'ขายาว', shorts: 'ขาสั้น', skirt: 'กระโปรง', cargo: 'คาร์โก้', changpants: 'กางเกงช้าง', sarong: 'ผ้าซิ่น' };
export const ACCS: Record<string, string> = { none: 'ไม่ใส่', glasses: 'แว่น', hat: 'หมวก', earring: 'ต่างหู', necklace: 'สร้อย', headphones: 'หูฟัง', cap: 'หมวกแก๊ป', sunglasses: 'แว่นดำ', goldchain: 'สร้อยทอง', mask: 'หน้ากากผ้า', helmet: 'หมวกกันน็อก', backpack: 'เป้สะพาย', bag: 'กระเป๋าสะพายข้าง' };
export const CLOTH_COLORS = ['#f4efe4', '#ff6b4a', '#ffc145', '#3fa796', '#31565c', '#5a7bb0', '#b6465f', '#9cc5a1', '#8c6a4f', '#22262b'];
export const EYES = ['#2b1d14', '#5a3a1e', '#3e6b4f', '#3f6d92'];
/** ชุดที่ต้องซื้อก่อนใส่ */
export const PAID_WEAR: Record<string, number> = { hoodie: 590, jacket: 1290, dress: 1450, polo: 420, hawaii: 380, suit: 6900, football: 650, varsity: 2400, thaisilk: 4200, cargo: 690, changpants: 199, sarong: 850, hat: 320, glasses: 480, earring: 650, necklace: 890, headphones: 1100, cap: 290, sunglasses: 990, goldchain: 28500, mask: 60, helmet: 750, backpack: 890, bag: 1250 };

export const defaultLook = (g: 'm' | 'f' | 'x' = 'm'): Look => ({ hair: g === 'f' ? 'bob' : g === 'm' ? 'side' : 'messy', hairC: '#3b2a20', skin: '#e8b88f', eyeC: '#2b1d14', top: 'tee', topC: '#ff6b4a', bottom: 'pants', botC: '#31565c', shoeC: '#f4efe4', acc: 'none', height: g === 'f' ? 0.96 : 1, build: 1, faceW: 1, eye: 1, nose: 1 });
export function newPlayer(o: { name: string; gender: 'm' | 'f' | 'x'; age: number; look: Look; traits: string[]; goal: string }): Player {
  const skills: Record<string, number> = {}; for (const k in SKILLS) skills[k] = 0; skills[GOALS[o.goal].skill] = 1;
  return { ...o, age: Math.max(18, o.age), needs: { hunger: 62, energy: 88, hygiene: 48, bladder: 42, social: 55, fun: 58, comfort: 66, stress: 18 }, happiness: 62, health: 92, hp: 100, armor: 0, drunk: 0, skills, inv: { snack: 2, egg: 3, rice: 1 }, money: 5000,
    place: 'home_room', x: 0.6, z: 1.4, yaw: 0, job: null, home: 'home_room', owned: [], cars: [], furn: { home_room: INTERIORS.home_room.objects.map(([id, x, z, r]) => ({ id, x, z, r })) }, rep: 30, fame: 0,
    wardrobe: ['tee', 'shirt', 'tank', 'pants', 'shorts', 'skirt', 'none', o.look.top, o.look.bottom, o.look.acc], loan: 0, stocks: {}, biz: {} };
}
/** ทักษะและพัฒนาการของตัวละคร */
export class CharacterManager {
  constructor(private g: Game) {}
  level(sk: string) { return Math.floor(this.g.s.player.skills[sk] ?? 0); }
  gain(sk: string, xp: number) {
    const p = this.g.s.player, a = p.skills[sk] ?? 0; if (a >= 10) return;
    let k = 1; const T = (t: string) => this.g.has(t);
    if (T('genius') && (sk === 'logic' || sk === 'business')) k = 1.4; if (T('creative') && sk === 'creativity') k = 1.4; if (T('foodie') && sk === 'cooking') k = 1.4;
    if (sk === 'fitness') k *= T('active') ? 1.4 : T('lazy') ? 0.7 : 1; if (GOALS[p.goal].skill === sk) k *= 1.15; k *= 0.7 + p.happiness / 200;
    p.skills[sk] = clamp(a + xp * k / (70 * (1 + a * 0.55)), 0, 10);
    if (Math.floor(p.skills[sk]) > Math.floor(a)) { this.g.stat('levelups'); this.g.bus.emit('toast', { text: `ทักษะ${SKILLS[sk][0]}ขึ้นเป็นระดับ ${Math.floor(p.skills[sk])}`, icon: SKILLS[sk][1], tone: 'good' }); this.g.bus.emit('sfx', 'level'); }
  }
}
