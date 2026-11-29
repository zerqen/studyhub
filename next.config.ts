import type { NextConfig } from "next";

/** Заголовки безопасности для всех ответов */
const securityHeaders = [
  // Сайт нельзя встроить в чужую страницу (защита от кликджекинга); формы — только на свой сайт
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Только HTTPS (2 года)
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Микрофон нужен для голосового ввода и записи лекций, камера — для фото тетради через <input capture>
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
];

/** Заголовки для /api/files/: встраивание PDF разрешено только в iframe на своём сайте */
const fileSecurityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'self'; base-uri 'self'; form-action 'self'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    // Интерактивные схемы (/api/interactive/…) отдают свои заголовки; /api/files/… разрешают iframe на том же origin (читалка PDF)
    return [
      { source: "/", headers: securityHeaders },
      { source: "/:path((?!api/interactive/|api/files/).*)", headers: securityHeaders },
      { source: "/api/files/:path*", headers: fileSecurityHeaders },
      // Файлы компилятора лежат в папке с номером версии и не меняются
      { source: "/wasm/compiler/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  serverExternalPackages: ["bcryptjs", "@prisma/client", "unpdf"],
  experimental: {
    serverActions: {
      bodySizeLimit: "16mb",
    },
    // Клиент держит уже открытые страницы 30 с: «назад» и повторные переходы — мгновенно
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    // Импортировать только используемые иконки
    optimizePackageImports: ["lucide-react", "date-fns"],
  },
};

export default nextConfig;
