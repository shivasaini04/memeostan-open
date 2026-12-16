"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState, MemeView } from "@/lib/game/types";
import { api, shrinkImage } from "./client";

export default function PostBox({ onPosted }: { onPosted: (s: GameState, m: MemeView) => void }) {
  const [caption, setCaption] = useState("");
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [shrinking, setShrinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const pick = useRef(0); // ignores a slow resize that was replaced or removed

  useEffect(() => {
    if (!image) return setPreview("");
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function clearImage() {
    pick.current++;
    setImage(null);
    setShrinking(false);
    if (file.current) file.current.value = "";
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    const id = ++pick.current;
    setImage(null);
    setError("");
    setShrinking(true);
    try {
      const small = await shrinkImage(chosen);
      if (id === pick.current) setImage(small);
    } catch (err) {
      if (id === pick.current) {
        clearImage();
        setError((err as Error).message);
      }
    } finally {
      if (id === pick.current) setShrinking(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const side = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    if (!side) return;
    if (!caption.trim()) return setError("Write a caption first.");
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("caption", caption.trim());
    form.set("side", side);
    if (image) form.set("image", image, "meme.jpg");
    try {
      const { state, meme } = await api<{ state: GameState; meme: MemeView }>("/api/game/post", { method: "POST", body: form });
      setCaption("");
      clearImage();
      onPosted(state, meme);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} aria-label="Post a meme" noValidate>
      <label>
        Your meme caption
        <textarea
          value={caption}
          onChange={e => setCaption(e.target.value)}
          maxLength={200}
          rows={3}
          placeholder="Answer the decree. Or don’t."
        />
      </label>
      <p className="small count">{caption.length}/200</p>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="preview" src={preview} alt="Picture you are about to post" />
      )}
      <input ref={file} type="file" accept="image/*" hidden onChange={e => void choose(e.target.files?.[0])} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {image ? (
          <button type="button" className="btn plain" onClick={clearImage}>Remove picture</button>
        ) : (
          <button type="button" className="btn plain" disabled={shrinking} onClick={() => file.current?.click()}>
            {shrinking ? "Shrinking…" : "Add picture"}
          </button>
        )}
      </div>
      <p className="small" role="status">{busy ? "Posting…" : "Post your meme: pick a side."}</p>
      <div className="row">
        <button className="btn grow loyal" value="loyal" disabled={busy || shrinking}>Obey</button>
        <button className="btn grow" value="rebel" disabled={busy || shrinking}>Rebel</button>
      </div>
    </form>
  );
}
