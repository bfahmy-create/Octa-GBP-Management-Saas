"use client";
import { useState } from "react";

const MAX_SIDE = 2400;
const MAX_TOTAL = 3.8 * 1024 * 1024; // keep the whole upload under the 4 MB request limit

/** Shrinks a large photo in the browser (JPEG, longest side 2400px) so uploads stay small and fast. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || (file.size < 1_200_000 && file.type === "image/jpeg")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
}

export function PhotoInput({ label, tooBig, working }: { label: string; tooBig: string; working: string }) {
  const [note, setNote] = useState("");
  return (
    <div>
      <label className="label" htmlFor="files">{label}</label>
      <input
        id="files"
        name="files"
        type="file"
        multiple
        accept="image/jpeg,image/png"
        className="input"
        onChange={async (e) => {
          const input = e.currentTarget;
          const files = [...(input.files ?? [])];
          if (!files.length) return;
          setNote(working);
          const out = await Promise.all(files.map(shrink));
          const dt = new DataTransfer();
          out.forEach((f) => dt.items.add(f));
          input.files = dt.files;
          setNote(out.reduce((n, f) => n + f.size, 0) > MAX_TOTAL ? tooBig : "");
        }}
      />
      {note && <p className="muted mt-1 text-xs">{note}</p>}
    </div>
  );
}
