import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const salida = resolve(raiz, 'dist');

await rm(salida, { recursive: true, force: true });
await mkdir(resolve(salida, 'data'), { recursive: true });

for (const nombre of ['css', 'js', 'img']) {
  await cp(resolve(raiz, nombre), resolve(salida, nombre), { recursive: true });
}

await cp(resolve(raiz, 'index.html'), resolve(salida, 'index.html'));
await cp(resolve(raiz, 'data/pensum.json'), resolve(salida, 'data/pensum.json'));
