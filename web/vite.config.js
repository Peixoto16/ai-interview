// VITE: transforma o JSX em JavaScript que o navegador entende e gera web/dist/ (o build).
// No desenvolvimento (`npm run web:dev`), repassa /vagas e /sessoes para o servidor da porta 3000.

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const SERVIDOR_LOCAL = "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { proxy: { "/vagas": SERVIDOR_LOCAL, "/sessoes": SERVIDOR_LOCAL } },
});
