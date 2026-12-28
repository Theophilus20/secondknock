"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { dropPhoto } from "@/app/actions";
import type { PhotoView } from "@/lib/photos";
import { useWords } from "./i18n";

const Ring = ({ x, y }: { x: number; y: number }) => <i className="ring" style={{ left: `${x}%`, top: `${y}%` }} aria-hidden="true" />;

/** The device that was really on the bench, beside the drawing of a typical one. */
export function Photo({ photo, device, own = false }: { photo: PhotoView; device: string; own?: boolean }) {
  const { t } = useWords();
  const router = useRouter();
  const [gone, setGone] = useState(false);
  const caption = t("photo.of", { device: photo.device || device, name: photo.by });
  if (gone) return null;
  return (
    <figure className="photo">
      <span><img src={`/photo/${photo.id}`} alt={caption} loading="lazy" />{photo.x !== null && photo.y !== null && <Ring x={photo.x} y={photo.y} />}</span>
      <figcaption>
        {caption} {photo.x !== null && t("photo.fault")} {photo.mine && !photo.shared && t("photo.mine")}{" "}
        {own && photo.mine && <button type="button" className="link noprint" onClick={async () => { if (await dropPhoto(photo.id).catch(() => false)) { setGone(true); router.refresh(); } }}>{t("photo.remove")}</button>}
      </figcaption>
    </figure>
  );
}

export interface Taken {
  blob: Blob;
  x: number | null;
  y: number | null;
}
const LONGEST_SIDE = 1280;

/** Drawn again on a canvas and smaller, which also leaves behind the place and time a phone writes into its photos. */
async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const by = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * by);
  canvas.height = Math.round(picture.height * by);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  for (const quality of [0.82, 0.65, 0.45]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && blob.size < 850_000) return blob;
  }
  throw new Error("too big");
}

export function PhotoPicker({ onChange }: { onChange: (taken: Taken | null) => void }) {
  const { t } = useWords();
  const input = useRef<HTMLInputElement>(null);
  const [taken, setTaken] = useState<(Taken & { url: string }) | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => () => { if (taken) URL.revokeObjectURL(taken.url); }, [taken?.url]);
  const set = (next: typeof taken) => { setTaken(next); onChange(next); };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBad(false);
    try {
      const blob = await shrink(file);
      set({ blob, x: null, y: null, url: URL.createObjectURL(blob) });
    } catch {
      setBad(true);
    }
  };
  const mark = (e: MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    // Pressed from the keyboard there is no place, so the middle is as good a start as any.
    const at = e.detail === 0 ? [50, 50] : [((e.clientX - b.left) / b.width) * 100, ((e.clientY - b.top) / b.height) * 100];
    set({ ...taken!, x: Math.round(at[0]! * 10) / 10, y: Math.round(at[1]! * 10) / 10 });
  };
  return (
    <fieldset className="stack tight">
      <legend>{t("photo.title")}</legend>
      <p className="hint">{t("photo.b")}</p>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void choose(e)} />
      {taken ? (
        <div className="photo">
          <button type="button" className="spot" onClick={mark} aria-label={t("photo.mark")}><img src={taken.url} alt="" />{taken.x !== null && taken.y !== null && <Ring x={taken.x} y={taken.y} />}</button>
          <p className="hint">{t("photo.mark")} <button type="button" className="link" onClick={() => set(null)}>{t("photo.remove")}</button></p>
        </div>
      ) : <div><button type="button" className="btn small" onClick={() => input.current?.click()}>{t("photo.choose")}</button></div>}
      {bad && <p className="error" role="alert">{t("photo.bad")}</p>}
    </fieldset>
  );
}
