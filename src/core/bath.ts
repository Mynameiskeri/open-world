/** ห้องน้ำแยกเป็นห้องจริง: ย้ายสุขภัณฑ์ออกจากห้องหลักไปอยู่ห้องติดกัน มีผนัง มีประตู */
import type { Bath, Interior, ObjectDef } from './types';
type O = [string, number, number, number];
interface R { x0: number; z0: number; x1: number; z1: number }
export const BATH_W = 2.7, DOOR_W = 1.05;
const dim = (id: string, a: number, D: Record<string, ObjectDef>) => { const [w, d] = D[id].size; return Math.abs(Math.sin(a * Math.PI / 180)) > 0.5 ? [d, w] : [w, d]; };
/** พื้นที่หน้าประตูห้องน้ำฝั่งห้องหลัก ต้องโล่งเสมอ */
export const bathDoor = (w: number, b: Bath): R => { const z = b.z0 + 1.5, x = b.side * w / 2; return { x0: Math.min(x, x - b.side * 1), x1: Math.max(x, x - b.side * 1), z0: z - 0.62, z1: z + 0.62 }; };
export function splitBath(I: Interior, D: Record<string, ObjectDef>): Interior {
  const T = I.objects.find(o => o[0] === 'toilet'); if (!T || I.bath) return I; const side = T[1] >= 0 ? 1 : -1, W = I.w / 2, H = I.d / 2, showers = I.objects.filter(o => o[0] === 'shower').length;
  const objects = I.objects.filter(o => !(o[0] === 'toilet' || o[0] === 'shower' || ['sink', 'partition', 'toilet_door'].includes(o[0]) && Math.abs(o[1] - T[1]) < 1.3 && Math.abs(o[2] - T[2]) < 1.7)) as O[];
  const len = Math.min(I.d, showers ? 2.05 + showers * 1.35 : 2.5); let best = -H, bs = 1e9; for (let z0 = -H; z0 <= H - len + 1e-6; z0 += 0.25) { const q = bathDoor(I.w, { side, z0, len, showers }), n = objects.filter(o => { if (D[o[0]].solid === false) return false; const [w, d] = dim(o[0], o[3], D); return o[1] - w / 2 < q.x1 && o[1] + w / 2 > q.x0 && o[2] - d / 2 < q.z1 && o[2] + d / 2 > q.z0; }).length, s = n * 50 + Math.abs(z0 + 0.6 - T[2]) + (q.z1 > H - 0.6 ? 80 : 0); if (s < bs) { bs = s; best = z0; } }
  const bath: Bath = { side, z0: best, len, showers }, q = bathDoor(I.w, bath); return { ...I, bath, objects: objects.filter(o => { const [w, d] = dim(o[0], o[3], D); return !(D[o[0]].solid !== false && o[1] - w / 2 < q.x1 && o[1] + w / 2 > q.x0 && o[2] - d / 2 < q.z1 && o[2] + d / 2 > q.z0); }) }; }
/** สุขภัณฑ์ประจำห้องน้ำ (ติดตั้งมากับอาคาร ย้ายไม่ได้) */
export function bathObjects(w: number, b: Bath): O[] { const X = w / 2, s = b.side, o: O[] = [['toilet', s * (X + BATH_W - 0.75), b.z0 + 0.62, 0], ['sink', s * (X + 0.75), b.z0 + 0.36, 0]]; for (let i = 0; i < b.showers; i++) o.push(['shower', s * (X + BATH_W - 0.68), b.z0 + b.len - 0.7 - i * 1.32, -90 * s]); return o; }
/** ผนังเป็นกล่องทึบสำหรับการชน: ส่วนนอกอาคารฝั่งห้องน้ำ และผนังกั้นที่เว้นช่องประตู */
export function bathWalls(w: number, d: number, b: Bath): R[] { const X = w / 2, H = d / 2, z1 = b.z0 + b.len, zd = b.z0 + 1.5, s = b.side, mk = (x0: number, x1: number, za: number, zb: number): R => ({ x0: Math.min(s * x0, s * x1), x1: Math.max(s * x0, s * x1), z0: za, z1: zb }), o: R[] = [mk(X, X + 0.12, b.z0, zd - DOOR_W / 2), mk(X, X + 0.12, zd + DOOR_W / 2, z1)]; if (b.z0 > -H + 0.01) o.push(mk(X, X + BATH_W + 0.5, -H - 0.5, b.z0)); if (z1 < H - 0.01) o.push(mk(X, X + BATH_W + 0.5, z1, H + 0.5)); return o; }
export const inBath = (w: number, b: Bath | undefined, x: number, z: number) => !!b && x * b.side > w / 2 + 0.05 && z > b.z0 && z < b.z0 + b.len;
export const blocksBath = (I: Interior, x: number, z: number, w: number, d: number) => { if (!I.bath) return false; const q = bathDoor(I.w, I.bath); return x - w / 2 < q.x1 - 0.02 && x + w / 2 > q.x0 + 0.02 && z - d / 2 < q.z1 - 0.02 && z + d / 2 > q.z0 + 0.02; };
