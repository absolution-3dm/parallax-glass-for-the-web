import registry from "./materials.json";

export const glassMaterialKeys = [
  "blur",
  "tint",
  "fill",
] as const;

export type GlassMaterialKey = (typeof glassMaterialKeys)[number];

export type GlassMaterialParams = {
  blur: number;
  tint: number;
  fill: string;
};

export type GlassMaterialMode = "dark" | "light";
export type GlassPhysicalMaterialName = keyof typeof registry.physical;
export type GlassSemanticMaterialName = keyof typeof registry.recipes;
export type GlassMaterialName = GlassPhysicalMaterialName | GlassSemanticMaterialName;
export type GlassMaterialInput =
  | GlassMaterialName
  | ({ preset?: GlassMaterialName } & Partial<GlassMaterialParams>);

const ranges: Record<
  Exclude<GlassMaterialKey, "fill">,
  readonly [number, number]
> = {
  blur: [0, Number.POSITIVE_INFINITY],
  tint: [0, 1],
};

const physicalNameSet = new Set<string>(Object.keys(registry.physical));
const semanticNameSet = new Set<string>(Object.keys(registry.recipes));
const materialKeySet = new Set<string>(glassMaterialKeys);

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown, key: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`Glass material "${key}" must be a finite number.`);
  }
  return value;
}

function normalizeHexColor(value: unknown) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new TypeError('Glass material "fill" must use #RRGGBB.');
  }
  return value.toLowerCase();
}

function normalizeMaterialValue(key: GlassMaterialKey, value: unknown): number | string {
  if (key === "fill") return normalizeHexColor(value);
  const [min, max] = ranges[key];
  return clamp(finiteNumber(value, key), min, max);
}

export function normalizeGlassMaterialParams(value: unknown): GlassMaterialParams {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Glass material parameters must be an object.");
  }

  const source = value as Record<string, unknown>;
  const normalized = {} as GlassMaterialParams;
  for (const key of glassMaterialKeys) {
    if (!(key in source)) {
      throw new TypeError(`Glass material is missing "${key}".`);
    }
    (normalized as Record<GlassMaterialKey, number | string>)[key] =
      normalizeMaterialValue(key, source[key]);
  }
  return normalized;
}

export function normalizeGlassMaterialOverrides(
  value: unknown,
): Partial<GlassMaterialParams> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Glass material overrides must be an object.");
  }

  const source = value as Record<string, unknown>;
  const normalized: Partial<GlassMaterialParams> = {};
  for (const key of Object.keys(source)) {
    if (!materialKeySet.has(key)) {
      throw new TypeError(`Unknown glass material parameter "${key}".`);
    }
    const materialKey = key as GlassMaterialKey;
    (normalized as Record<string, number | string>)[materialKey] =
      normalizeMaterialValue(materialKey, source[materialKey]);
  }
  return normalized;
}

export function isGlassMaterialName(value: unknown): value is GlassMaterialName {
  return (
    typeof value === "string" &&
    (physicalNameSet.has(value) || semanticNameSet.has(value))
  );
}

export function getGlassMaterialSource(name: GlassMaterialName): GlassMaterialParams {
  if (!isGlassMaterialName(name)) {
    throw new TypeError(`Unknown glass material preset "${String(name)}".`);
  }

  if (physicalNameSet.has(name)) {
    return Object.freeze(
      normalizeGlassMaterialParams(
        registry.physical[name as GlassPhysicalMaterialName],
      ),
    );
  }

  const recipe = registry.recipes[name as GlassSemanticMaterialName];
  if (!physicalNameSet.has(recipe.base)) {
    throw new TypeError(
      `Glass material recipe "${name}" has unknown base "${recipe.base}".`,
    );
  }
  const base = normalizeGlassMaterialParams(
    registry.physical[recipe.base as GlassPhysicalMaterialName],
  );
  const overrides = normalizeGlassMaterialOverrides(recipe.overrides);
  return Object.freeze(normalizeGlassMaterialParams({ ...base, ...overrides }));
}

export function resolveGlassMaterial(
  input: GlassMaterialInput = "regular",
  mode: GlassMaterialMode = "dark",
): GlassMaterialParams {
  let name: GlassMaterialName = "regular";
  let overrides: Partial<GlassMaterialParams> = {};

  if (typeof input === "string") {
    if (!isGlassMaterialName(input)) {
      throw new TypeError(`Unknown glass material preset "${input}".`);
    }
    name = input;
  } else if (input && typeof input === "object" && !Array.isArray(input)) {
    const { preset, ...rawOverrides } = input;
    if (preset !== undefined) {
      if (!isGlassMaterialName(preset)) {
        throw new TypeError(`Unknown glass material preset "${String(preset)}".`);
      }
      name = preset;
    }
    overrides = normalizeGlassMaterialOverrides(rawOverrides);
  } else {
    throw new TypeError("Glass material must be a preset name or an override object.");
  }

  if (mode !== "light" && mode !== "dark") {
    throw new TypeError(`Unknown glass material mode "${String(mode)}".`);
  }
  const source = getGlassMaterialSource(name);
  // Like the portfolio, light glass uses its own neutral luminosity layer.
  // Explicit colors are always applied after choosing the mode.
  const appearance = mode === "light" ? registry.light : source;
  return Object.freeze({ blur: source.blur, ...appearance, ...overrides });
}
