"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { requireHubMembership } from "../../lib/hub/membership";

type Result = { message: string; error: boolean };
export async function saveIdentity(_previous: Result, form: FormData): Promise<Result> {
  const { supabase, membership } = await requireHubMembership();
  const name = form.get("name");
  const bio = form.get("bio");
  const file = form.get("avatar");
  const remove = form.has("remove");
  if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 120 ||
      typeof bio !== "string" || bio.length > 240) return { error: true, message: "Confira o nome e a apresentação." };

  let avatar: string | null = null;
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile) {
    if (file.size > 350_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      return { error: true, message: "Escolha uma imagem JPG, PNG ou WebP de até 350 KB." };
    }
    try {
      const decoder = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 12_000_000, failOn: "error" });
      const { format } = await decoder.metadata();
      if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("invalid avatar");
      const normalized = await decoder.rotate().resize(192, 192, { fit: "cover" }).webp({ quality: 78 }).toBuffer();
      avatar = `data:image/webp;base64,${normalized.toString("base64")}`;
    } catch {
      return { error: true, message: "Não foi possível abrir a foto. Experimente outra imagem." };
    }
  }
  const { error } = await supabase.rpc("hub_save_personal_profile", {
    p_org: membership.organization_id, p_name: name, p_bio: bio, p_avatar: avatar,
    p_avatar_action: hasFile ? "replace" : remove ? "remove" : "keep",
  });
  if (error) return { error: true, message: "Não foi possível salvar o perfil." };
  revalidatePath("/", "layout");
  return { error: false, message: "Perfil atualizado." };
}
