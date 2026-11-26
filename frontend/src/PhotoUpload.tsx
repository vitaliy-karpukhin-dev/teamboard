import { useId, type RefObject } from "react";

const photoTypes = ["image/jpeg", "image/png", "image/webp"];

export function PhotoUpload({ inputRef, file, disabled, label = "Foto hinzufügen", onChange }: {
  inputRef: RefObject<HTMLInputElement | null>;
  file: File | null;
  disabled: boolean;
  label?: string;
  onChange: (file: File | null, error: string) => void;
}) {
  const id = useId();

  return <div className="photo-upload">
    <input id={id} className="photo-upload-input" ref={inputRef} type="file"
      accept={photoTypes.join(",")} disabled={disabled} onChange={(event) => {
        const next = event.currentTarget.files?.[0] ?? null;
        if (next && (!photoTypes.includes(next.type) || next.size > 5 * 1024 * 1024)) {
          event.currentTarget.value = "";
          onChange(null, "Wähle ein Foto im Format JPG, PNG oder WebP mit höchstens 5 MB.");
          return;
        }
        onChange(next, "");
      }} />
    <label className="button photo-upload-button" htmlFor={id}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 16V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
      </svg>
      {label}
    </label>
    {file && <span className="photo-upload-name" title={file.name}>{file.name}</span>}
  </div>;
}
