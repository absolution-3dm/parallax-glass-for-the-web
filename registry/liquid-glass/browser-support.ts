export type BrowserIdentity = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
};

export type GlassBrowserSupport = {
  isIOS: boolean;
  isSafari: boolean;
  isFirefox: boolean;
};

export function detectGlassBrowserSupport(
  identity: BrowserIdentity,
): GlassBrowserSupport {
  const { userAgent, platform, maxTouchPoints } = identity;
  const isIOS =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);

  return {
    isIOS,
    isSafari:
      isIOS || /^((?!chrome|chromium|android).)*safari/i.test(userAgent),
    isFirefox: /Firefox/.test(userAgent),
  };
}

function currentBrowserIdentity(): BrowserIdentity {
  if (typeof navigator === "undefined") {
    return { userAgent: "", platform: "", maxTouchPoints: 0 };
  }

  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  };
}

export const glassBrowserSupport = detectGlassBrowserSupport(
  currentBrowserIdentity(),
);

/** Only a browser with a native drawable and element uploads can run a stage. */
export function supportsGlassStage(): boolean {
  return !glassBrowserSupport.isSafari && !glassBrowserSupport.isFirefox &&
    typeof HTMLCanvasElement !== "undefined" &&
    typeof WebGL2RenderingContext !== "undefined" &&
    "moveBefore" in HTMLCanvasElement.prototype &&
    "requestPaint" in HTMLCanvasElement.prototype &&
    "updateElementGeometry" in HTMLCanvasElement.prototype &&
    "texElementSubImage2D" in WebGL2RenderingContext.prototype;
}
