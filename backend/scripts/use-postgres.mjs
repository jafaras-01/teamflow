// Mengganti provider Prisma dari sqlite (lokal) ke postgresql (produksi). Dipakai saat build di server.
import fs from 'fs';
const f = new URL('../prisma/schema.prisma', import.meta.url);
fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('provider = "sqlite"', 'provider = "postgresql"'));
console.log('Prisma provider -> postgresql');
