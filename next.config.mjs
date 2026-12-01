/** @type {import('next').NextConfig} */
// NEXT_DIST_DIR: os testes automáticos usam uma pasta própria, para não se atropelarem com o `npm run dev`.
const nextConfig = { reactStrictMode: true, distDir: process.env.NEXT_DIST_DIR || ".next" };
export default nextConfig;
