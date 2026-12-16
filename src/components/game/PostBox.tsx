"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState, MemeView } from "@/lib/game/types";
import { api, shrinkImage } from "./client";

// The cartoon characters in public/stickers.
const STICKERS = ["potato", "naps", "goat", "pigeon", "police"];

export default function PostBox({ onPosted }: { onPosted: (s: GameState, m: MemeView, moved: boolean) => void }) {
  const [caption, setCaption] = useState("");
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [sticker, setSticker] = useState("");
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
    setSticker("");
    setShrinking(false);
    if (file.current) file.current.value = "";
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    const id = ++pick.current;
    setImage(null);
    setSticker("");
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

  // A sticker is attached like any photo; tapping it again takes it off.
  async function chooseSticker(name: string) {
    const again = sticker === name;
    clearImage();
    setError("");
    if (again) return;
    const id = pick.current;
    setSticker(name);
    setShrinking(true);
    try {
      const res = await fetch(`/stickers/${name}.jpg`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      if (id === pick.current) setImage(blob);
    } catch {
      if (id === pick.current) {
        setSticker("");
        setError("That picture did not load. Try again.");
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
      const { state, meme, moved } = await api<{ state: GameState; meme: MemeView; moved: boolean }>("/api/game/post", { method: "POST", body: form });
      setCaption("");
      clearImage();
      onPosted(state, meme, moved);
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
          rows={2}
          placeholder="Answer the decree. Or don’t."
        />
      </label>
      {caption.length > 150 && <p className="small count">{caption.length}/200</p>}
      <div className="stickers" role="group" aria-label="Add a picture (optional)">
        {STICKERS.map(name => (
          <button key={name} type="button" aria-pressed={sticker === name} aria-label={`${name} sticker`} onClick={() => void chooseSticker(name)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/stickers/${name}.jpg`} alt="" />
          </button>
        ))}
        <button type="button" onClick={() => file.current?.click()}>+ Photo</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={e => void choose(e.target.files?.[0])} />
      {preview && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="preview" src={preview} alt="Picture you are about to post" />
          <button type="button" className="btn plain" onClick={clearImage}>Remove picture</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <p className="small" role="status">{busy ? "Posting…" : shrinking ? "Getting the picture…" : ""}</p>
      <div className="row">
        <button className="btn grow loyal" value="loyal" disabled={busy || shrinking}>Obey</button>
        <button className="btn grow" value="rebel" disabled={busy || shrinking}>Rebel</button>
      </div>
    </form>
  );
}
