// รวบรวมชื่อไอคอนที่ใช้จริงใน src แล้วฝัง SVG ของ Lucide (ISC) ลง src/ui/icons.gen.ts
import fs from 'node:fs'; import path from 'node:path';
const dir = 'node_modules/lucide-static/icons', have = new Set(fs.readdirSync(dir).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4))), used = new Set();
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(ts|json)$/.test(f) && !f.endsWith('.gen.ts')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)) if (have.has(m[1])) used.add(m[1]); } }; walk('src');
const body = n => fs.readFileSync(path.join(dir, n + '.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace('</svg>', '').replace(/\s*\n\s*/g, '');
fs.writeFileSync('src/ui/icons.gen.ts', '// สร้างโดย tools/icons.mjs — อย่าแก้มือ\nexport const ICONS: Record<string, string> = ' + JSON.stringify(Object.fromEntries([...used].sort().map(n => [n, body(n)])), null, 0) + ';\n'); console.log(used.size, 'icons');
