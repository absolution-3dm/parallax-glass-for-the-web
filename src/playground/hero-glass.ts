import { useEffect, useState } from "react";

const heroSettings = {
  blurRadius: 5,
  refThickness: 32,
  refDistance: 0.055,
  refFactor: 1.85,
  refSplay: 36,
  refDispersion: 7,
  reflectionWidth: 4,
  refFresnelFactor: 14,
};

// A full desktop ray can cross several bevels on the smaller mobile faces.
const compactHeroSettings = {
  ...heroSettings,
  refThickness: 25,
  refDistance: 0.042,
  refDispersion: 4,
};

export function useHeroGlassSettings() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const layout = matchMedia("(max-width: 720px)");
    const sync = () => setCompact(layout.matches);
    sync();
    layout.addEventListener("change", sync);
    return () => layout.removeEventListener("change", sync);
  }, []);
  return compact ? compactHeroSettings : heroSettings;
}
