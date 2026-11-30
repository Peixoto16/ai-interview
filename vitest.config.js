// VITEST: roda os testes das telas React num navegador de mentira (jsdom), sem abrir navegador.
// Os testes de domínio, api, estado e controlador continuam no `node --test`.

import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: { environment: "jsdom", include: ["test/web/**/*.test.jsx"] },
});
