// En desarrollo local: VITE_API_URL=http://localhost:3000 (definido en .env.local)
// En Vercel (producción): la variable no se setea, queda vacía → URLs relativas que funcionan en el mismo dominio
const API_URL = import.meta.env.VITE_API_URL || '';

export default API_URL;
