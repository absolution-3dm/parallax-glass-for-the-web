import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { popupSurface } from "./popup-glass";

export type BackgroundPhoto = {
  id: number;
  alt: string;
  photographer: string;
  url: string;
  thumbnail: string;
  image: string;
};

export function PexelsPicker({ onPick, onClose }: {
  onPick: (photo: BackgroundPhoto) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photos, setPhotos] = useState<BackgroundPhoto[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(query: string, signal?: AbortSignal) {
    setBusy(true);
    setMessage("Searching…");
    try {
      const response = await fetch(`/api/pexels?q=${encodeURIComponent(query)}`, { signal });
      const data = await response.json();
      if (signal?.aborted) return;
      setPhotos(response.ok ? data : []);
      setMessage(response.ok ? data.length ? "" : "No photos found." : data.error);
    } catch {
      if (!signal?.aborted) setMessage("Pexels search is unavailable.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    void search("Mountains", controller.signal);
    return () => controller.abort();
  }, []);

  async function choose(photo: BackgroundPhoto) {
    setBusy(true);
    setMessage("Loading photo…");
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = photo.image;
    try {
      await image.decode();
      if (dialog.current?.open) onPick(photo);
    } catch {
      setMessage("This photo could not load. Try another.");
      setBusy(false);
    }
  }

  return (
    <dialog className="pexels-picker" aria-label="Choose a background" ref={dialog} onClose={onClose}>
      <LiquidGlass {...popupSurface} borderRadius={24} width="100%" height="auto" pointerAttraction={false}>
        <header>
          <a href="https://www.pexels.com/" target="_blank" rel="noreferrer">Photos by Pexels ↗</a>
          <button aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <form onSubmit={event => {
          event.preventDefault();
          const query = String(new FormData(event.currentTarget).get("query")).trim();
          if (query && !busy) void search(query);
        }}>
          <input aria-label="Search Pexels" name="query" required maxLength={80} defaultValue="Mountains" />
          <button disabled={busy}>Search</button>
        </form>
        <p role="status">{message}</p>
        <div>
          {photos.map(photo => (
            <figure key={photo.id}>
              <button disabled={busy} onClick={() => choose(photo)}>
                <img src={photo.thumbnail} alt={photo.alt || `Photo by ${photo.photographer}`} />
              </button>
              <figcaption><a href={photo.url} target="_blank" rel="noreferrer">{photo.photographer} ↗</a></figcaption>
            </figure>
          ))}
        </div>
      </LiquidGlass>
    </dialog>
  );
}
