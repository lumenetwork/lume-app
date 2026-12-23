import { useState } from "react";

/**
 * Uploads a picture (`/upload/photo`) and holds its key, for a form to save with whatever it belongs
 * to. `error` is why the last upload failed, or `failed` when there's no reason to give.
 */
export function useImageUpload(initialKey: string, failed: string) {
  const [key, setKey] = useState(initialKey);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/upload/photo", { method: "POST", body: form });
      const answer = (await response.json()) as { key?: string; error?: string };
      if (response.ok && answer.key) setKey(answer.key);
      else setError(answer.error ?? failed);
    } catch {
      setError(failed);
    } finally {
      setUploading(false);
    }
  }

  return { key, setKey, upload, uploading, error };
}

/** The picture types an upload accepts, for a file input. */
export const IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif";
