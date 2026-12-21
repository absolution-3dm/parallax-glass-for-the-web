import { CodeXml } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass, type GlassMaterialMode } from "../../registry/liquid-glass/liquid-glass";
import { popupSettings, popupSurface } from "../playground/popup-glass";
import { CodeBlock } from "../playground/code-block";

export function CodeDialog({ mode, material, css }: { mode: GlassMaterialMode; material: string; css: boolean }) {
  const example = `import { Button } from "@/components/ui/button"
import { GlassMaterial, GlassRoot } from "@/components/liquid-glass/glass-root"
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function GlassButton() {
  return (
    <GlassRoot quality="${css ? "css" : "high"}">
      <div className="relative h-64 overflow-hidden">
        <div className="absolute inset-0 bg-linear-to-br from-blue-700 to-violet-300" />
        <GlassMaterial blendWithBackdrop>
          <div className="absolute inset-0 grid place-items-center">
            <LiquidGlass material="${material}" materialMode="${mode}"
              width={160} height={44} borderRadius={22}>
              <Button variant="ghost" className="size-full rounded-full ${mode === "dark" ? "text-white" : "text-black"}">
                Try glass
              </Button>
            </LiquidGlass>
          </div>
        </GlassMaterial>
      </div>
    </GlassRoot>
  )
}`;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost"><CodeXml aria-hidden />View code</Button>
      </DialogTrigger>
      <GlassMaterial settings={popupSettings} blendWithBackdrop={false}>
        <DialogContent className="adoption-dialog">
          <LiquidGlass {...popupSurface} width="100%" height="auto" borderRadius={28}>
            <div className="adoption-snippet">
              <DialogHeader>
                <DialogTitle>Glass button</DialogTitle>
                <DialogDescription>shadcn/ui with the current material and renderer settings.</DialogDescription>
              </DialogHeader>
              <CodeBlock label="GlassButton.tsx" code={example} />
            </div>
          </LiquidGlass>
        </DialogContent>
      </GlassMaterial>
    </Dialog>
  );
}
