# TeamFlow (prototype)

React + Vite + TS + Tailwind | Express + Prisma + Socket.IO | SQLite (lokal) → PostgreSQL (produksi)

## Jalankan lokal
```
cd backend;  npm install; npx prisma db push; npm run seed; npm start     # http://localhost:4000
cd frontend; npm install; npm run dev                                      # http://localhost:5173
```
Akun demo (password `password123`): owner@ / pm@ / andi@ / sari@ `teamflow.test`

## Test
`cd backend; npm test`

## Catatan prototype
- Email undangan & reset password belum dikirim (tautan ditampilkan di UI). Diaktifkan saat produksi.
- Produksi: ganti `provider` di `schema.prisma` ke `postgresql`, set `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, dan `VITE_API_URL` di frontend.
