import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Относительные пути: сайт работает при любом имени репозитория
  base: "./",
  devtools: {
    apply: "serve",
  },
  plugins: [react()],
});
