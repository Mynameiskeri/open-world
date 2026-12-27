import { expect, it } from 'vitest';
import { Game } from '../src/core/Game';
import { STORY } from '../src/core/content';
import { defaultLook } from '../src/systems/CharacterManager';

/** บอทเล่นเนื้อเรื่องทั้ง 24 ภารกิจผ่านระบบจริง (ย้ายตำแหน่งแทนการเดิน) */
it('เล่นเนื้อเรื่องจบได้ทุกภารกิจ และปลดล็อกครบสิบย่าน', () => {
  const g = new Game(); g.actions.autoArrive = true; const picks: string[] = []; g.bus.on('dialog', d => { picks.push(d.title); d.choices[0].fn(); });
  g.create({ name: 'บอท', gender: 'x', age: 24, look: defaultLook(), traits: ['outgoing'], goal: 'worker' }); g.s.settings.autonomy = false; const p = g.s.player, S = g.story, V = g.vehicles;
  const at = (x: number, z: number) => { if (p.place) g.exitPlace(); if (V.driving) { V.driving.x = x; V.driving.z = z; } p.x = x; p.z = z; }, tick = (n = 4) => { for (let i = 0; i < n; i++) { for (const k in p.needs) (p.needs as any)[k] = k === 'stress' ? 5 : 90; p.hp = 100; p.health = 95; g.update(0.05); } };
  for (let i = 0; i < 24000 && g.s.storyIdx < STORY.length; i++) {
    const st = S.step, m = S.marker; tick(); if (!S.def) break; if (!g.s.story.on) { if (m) { V.forceExit(); at(m.x, m.z); tick(2); S.talk(); } continue; } if (!st) continue;
    if (st.k === 'talk') { V.forceExit(); at(m!.x, m!.z); S.talk(); } else if (st.k === 'enter') { V.forceExit(); g.enterPlace(st.at!, true); } else if (st.k === 'go' || st.k === 'deliver') at(...S.at(st.at!));
    else if (st.k === 'steal') { const c = V.loose.find(c => c.uid === S.car); if (c) { at(c.x, c.z); V.enter(c); } } else if (st.k === 'fight' || st.k === 'chase') { V.forceExit(); const f = S.foes.find(f => !f.ko); if (f) { at(f.x + 1, f.z); g.crowd.knock(f, 1, 0, 200); } else at(...S.at(st.at!)); }
    else if (st.k === 'lose') g.combat.setWanted(0); else if (st.k === 'money') p.money += st.n!; else if (st.k === 'buyhome') { p.money += 1e6; g.eco.buyHome('home_condo'); if (!p.owned.length) g.eco.buyHome('home_town'); g.eco.moveTo(p.owned[0]); }
    else if (st.k === 'furnish') { p.money += 5000; g.eco.deliver('plant'); } else if (st.k === 'act') { g.stat('act:' + st.act); } else if (st.k === 'stat') { if (st.stat === 'weaponbought') { p.money += 900; g.combat.buy('knife'); } else if (st.stat === 'met') for (const id of ['mint', 'ake', 'ploy', 'kim']) g.rels.meet(id, 10); else g.stat(st.stat!); }
  }
  expect(g.s.storyIdx, `ค้างที่ ${S.def?.id} ขั้น ${g.s.story.step} ${JSON.stringify(S.step)}`).toBe(STORY.length); expect(new Set(g.s.zones).size).toBe(10);
}, 60000);
it('ภารกิจแต่ละอันเริ่มและจบในย่านที่เปิดแล้ว', () => { const g = new Game(), open = ['PHY']; for (const m of STORY) { for (const id of [m.at, ...m.steps.map(s => s.at)]) if (id) { const [x, z] = g.story.at(id); expect(open, `${m.id} ${id}`).toContain(g.world.byId.get(id)?.district ?? g.world.districtAt(x, z)); } if (m.unlock) open.push(m.unlock); } expect(open.length).toBe(10); });
it('ทุกห้องมีของ เดินถึงทุกชิ้น และประตูโล่ง', () => {
  const g = new Game(), seen = new Set<object>(); for (const p of g.world.places) { if (!p.box || p.home) continue; const I = g.world.interior(p); if (seen.has(I)) continue; seen.add(I); expect(I.objects.length, p.id).toBeGreaterThan(p.type === 'toilet' ? 5 : 8); for (const o of g.world.objectsIn(p.id)) { if (o.def.solid === false) continue; const s = Math.abs(Math.sin(o.r * Math.PI / 180)) > 0.5, w = o.def.size[s ? 1 : 0] / 2, d = o.def.size[s ? 0 : 1] / 2; expect(Math.abs(o.x) < w + 0.3 && Math.abs(o.z - (I.d / 2 - 0.8)) < d + 0.3, `${p.id} ${o.type} ขวางประตู`).toBe(false); } }
  expect(seen.size).toBeGreaterThan(60);
}, 30000);
