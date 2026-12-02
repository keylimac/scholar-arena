import { copyFileSync, existsSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
for (const path of ['apps/api/.env', 'apps/web/.env.local']) {
  const target = fileURLToPath(new URL('../' + path, import.meta.url));
  const source = fileURLToPath(new URL('../' + path.replace(/\.env(?:\.local)?$/, '.env.example'), import.meta.url));
  if (!existsSync(target)) {
    copyFileSync(source, target, constants.COPYFILE_EXCL);
    console.log(`Created ${path}`);
  } else console.log(`Kept existing ${path}`);
}
console.log('Start MongoDB, then run npm run dev.');
