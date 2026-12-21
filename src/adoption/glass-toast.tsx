import { Bell, X } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass, type GlassMaterialMode, type GlassMaterialName } from "../../registry/liquid-glass/liquid-glass";

const toasterId = "adoption";

type Preview = {
  title: string; zoom: number; mode: GlassMaterialMode; material: GlassMaterialName;
};
const PreviewContext = createContext<Preview | null>(null);

function GlassToast({ id }: { id: number | string }) {
  const { title, zoom, mode, material } = useContext(PreviewContext)!;
  return (
    <LiquidGlass width="100%" height="auto" borderRadius={22} pointerAttraction={false}
      materialMode={mode} material={material} className="adoption-toast">
      <Bell aria-hidden size={20} />
      <div>
        <strong>{title}</strong>
        <p>Sonner · {zoom}% · <span className="toast-webgl">WebGL 2</span><span className="toast-css">CSS fallback</span></p>
      </div>
      <Button variant="ghost" size="icon" aria-label="Dismiss notification" onClick={() => toast.dismiss(id)}>
        <X aria-hidden />
      </Button>
    </LiquidGlass>
  );
}

export function showToast() {
  toast.custom(id => <GlassToast id={id} />, { toasterId, duration: 10000 });
}

// Keep the fixed mount outside the page's drawable and inside its React glass context.
export function AdoptionToaster(preview: Preview) {
  const [position, setPosition] = useState<"top-right" | "bottom-right">();
  useEffect(() => {
    // Keep the trigger reachable for repeated taps on the single-column layout.
    const compact = matchMedia("(max-width: 820px)");
    const place = () => setPosition(compact.matches ? "top-right" : "bottom-right");
    place();
    compact.addEventListener("change", place);
    return () => {
      compact.removeEventListener("change", place);
      for (const item of toast.getToasts()) {
        if ("toasterId" in item && item.toasterId === toasterId) toast.dismiss(item.id);
      }
    };
  }, []);
  return position && createPortal(
    <div className="adoption-notifications">
      <GlassMaterial blendWithBackdrop={false}>
        <PreviewContext.Provider value={preview}>
          <Toaster id={toasterId} position={position} theme={preview.mode} />
        </PreviewContext.Provider>
      </GlassMaterial>
    </div>,
    document.body,
  );
}
