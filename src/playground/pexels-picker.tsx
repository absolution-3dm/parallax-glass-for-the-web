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

// Public CDN photos keep the picker useful on static hosts and in local
// checkouts without a server-side search key. Never send a key to the client.
function publicPhoto(id: number): BackgroundPhoto {
  const src = `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb`;
  return { id, alt: `Pexels photo ${id}`, photographer: "", url: `https://www.pexels.com/photo/${id}/`,
    thumbnail: src + "&w=400", image: src + "&w=1920" };
}

const featured = [417173, 414171, 3408744, 167964, 355465, 1287145, 2387873, 1366919].map(publicPhoto);

export function PexelsPicker({ onPick, onClose }: {
  onPick: (photo: BackgroundPhoto) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photos, setPhotos] = useState<BackgroundPhoto[]>([]);
  const [external, setExternal] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(query: string, signal?: AbortSignal) {
    setBusy(true);
    setMessage("Searching…");
    try {
      const response = await fetch(`/api/pexels?q=${encodeURIComponent(query)}`, { signal });
      const data = await response.json();
      if (signal?.aborted) return;
      if (!response.ok || !Array.isArray(data)) throw new Error();
      setPhotos(data);
      setMessage(data.length ? "" : "No photos found.");
    } catch {
      if (signal?.aborted) return;
      setExternal(true);
      setPhotos(featured);
      setMessage("");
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
        {external ? <form onSubmit={event => {
          event.preventDefault();
          const link = String(new FormData(event.currentTarget).get("link")).trim();
          const id = link.match(/^https:\/\/(?:www\.)?pexels\.com\/(?:[a-z-]+\/)?photo\/(?:[^/?#]+-)?(\d+)\/?(?:[?#].*)?$/i)?.[1];
          if (id && !busy) void choose(publicPhoto(Number(id)));
          else setMessage("Paste a Pexels photo page link.");
        }}>
          <input name="link" aria-label="Pexels photo URL" placeholder="Paste a Pexels photo link" required />
          <button disabled={busy}>Apply</button>
          <a href="https://www.pexels.com/search/wallpaper/" target="_blank" rel="noreferrer">Search Pexels ↗</a>
        </form> : <form onSubmit={event => {
          event.preventDefault();
          const query = String(new FormData(event.currentTarget).get("query")).trim();
          if (query && !busy) void search(query);
        }}>
          <input aria-label="Search Pexels" name="query" required maxLength={80} defaultValue="Mountains" />
          <button disabled={busy}>Search</button>
        </form>}
        <p role="status">{message}</p>
        <div>
          {photos.map(photo => (
            <figure key={photo.id}>
              <button disabled={busy} onClick={() => choose(photo)}>
                <img src={photo.thumbnail} alt={photo.alt || `Photo by ${photo.photographer}`} />
              </button>
              <figcaption><a href={photo.url} target="_blank" rel="noreferrer">{photo.photographer || "View photo"} ↗</a></figcaption>
            </figure>
          ))}
        </div>
      </LiquidGlass>
    </dialog>
  );
}
