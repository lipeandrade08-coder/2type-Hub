"use client";

import Image from "next/image";
import { useActionState, useState } from "react";
import { SubmitButton } from "../components/submit-button";
import { saveIdentity } from "./identity-actions";

async function resizePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 384;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas context");
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
      side, side, 0, 0, 384, 384);
    const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!photo) throw new Error("Photo conversion failed");
    return new File([photo], "perfil.webp", { type: photo.type });
  } finally { bitmap.close(); }
}

export function IdentityForm({ initialName, initialBio, avatar }: {
  initialName: string; initialBio: string; avatar: string | null;
}) {
  const [result, action] = useActionState(async (previous: { error: boolean; message: string }, form: FormData) => {
    const photo = form.get("avatar");
    if (photo instanceof File && photo.size > 350_000) {
      if (photo.size > 15_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
        return { error: true, message: "Escolha uma foto JPG, PNG ou WebP com até 15 MB." };
      }
      try { form.set("avatar", await resizePhoto(photo)); } catch {
        return { error: true, message: "Não foi possível reduzir a foto. Experimente outra imagem." };
      }
    }
    return saveIdentity(previous, form);
  }, { error: false, message: "" });
  const [name, setName] = useState(initialName);
  const [bio, setBio] = useState(initialBio);
  return <form className="task-form" action={action}>
    <div className="identity-photo">
      {avatar ? <Image src={avatar} alt="Sua foto de perfil" width={76} height={76} unoptimized /> :
        <span className="account-avatar" aria-hidden="true">{name.trim().charAt(0).toLocaleUpperCase("pt-BR")}</span>}
      <label>Foto de perfil<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" /><span className="form-hint">JPG, PNG ou WebP, até 15 MB.</span></label>
    </div>
    {avatar && <label className="check-row"><input name="remove" type="checkbox" /> Remover a foto atual</label>}
    <label>Nome de exibição<input name="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>Sobre mim<textarea name="bio" rows={3} maxLength={240} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
    <SubmitButton pendingLabel="Salvando…">Salvar perfil</SubmitButton>
    {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
  </form>;
}
