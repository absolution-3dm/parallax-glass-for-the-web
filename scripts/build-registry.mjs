import { readFile, writeFile } from "node:fs/promises";

// Each published URL must work on its own, including from a local preview.
// Keep one source list for the shared stage instead of repeating it per control.
const manifest = JSON.parse(await readFile("registry/manifest.json", "utf8"));
const groups = new Map();
const items = manifest.items.map(({ files, extends: parent, ...item }) => {
  const paths = parent ? [...groups.get(parent), ...files] : files;
  groups.set(item.name, paths);
  return {
    ...item,
    files: paths.map(path => ({
      path: "registry/liquid-glass/" + path,
      type: path.endsWith(".txt") ? "registry:file" : "registry:ui",
      target: "components/liquid-glass/" + path,
    })),
  };
});
await writeFile("registry.json", JSON.stringify({ ...manifest, items }, null, 2) + "\n");
