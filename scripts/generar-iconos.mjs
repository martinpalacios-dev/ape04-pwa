// Genera los PNG del manifiesto a partir de public/icons/icon.svg.
// Uso: npm run iconos   (sharp es dependencia de desarrollo)
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = await readFile(path.join(dir, 'icon.svg'));

// Ícono normal (esquinas redondeadas propias del diseño).
for (const tam of [192, 512]) {
  await sharp(svg, { density: 384 }).resize(tam, tam).png().toFile(path.join(dir, `icon-${tam}.png`));
}

// Maskable: fondo a sangre completa y el dibujo dentro de la zona segura (80 % central).
const tam = 512;
const interior = Math.round(tam * 0.72);
const dibujo = await sharp(svg, { density: 384 }).resize(interior, interior).png().toBuffer();
await sharp({ create: { width: tam, height: tam, channels: 4, background: '#1E3A8A' } })
  .composite([{ input: dibujo, gravity: 'centre' }])
  .png()
  .toFile(path.join(dir, 'icon-maskable-512.png'));

// Ícono para iOS (sin transparencia).
await sharp({ create: { width: 180, height: 180, channels: 4, background: '#1E3A8A' } })
  .composite([{ input: await sharp(svg, { density: 384 }).resize(180, 180).png().toBuffer() }])
  .png()
  .toFile(path.join(dir, 'apple-touch-icon.png'));

console.log('Íconos generados en public/icons');
