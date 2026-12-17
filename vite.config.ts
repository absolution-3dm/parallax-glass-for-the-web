import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { searchPexels } from "./api/pexels";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(), tailwindcss(),
    {
      name: "pexels-dev-api",
      configureServer(server) {
        const { PEXELS_API_KEY } = loadEnv(mode, process.cwd(), "PEXELS_");
        server.middlewares.use("/api/pexels", async (req, res) => {
          if (req.method !== "GET") return res.writeHead(405).end();
          const response = await searchPexels(new URL(req.url ?? "/", "http://localhost"), PEXELS_API_KEY);
          response.headers.forEach((value, name) => res.setHeader(name, value));
          res.writeHead(response.status).end(await response.text());
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
