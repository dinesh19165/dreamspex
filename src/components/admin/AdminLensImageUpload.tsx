import { useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, Trash2, Upload } from 'lucide-react';
import { resolveCmsMediaUrl } from '../../config/api';
import { AdminApiError } from '../../services/adminService';

type AdminLensImageUploadProps = {
  imageUrl: string;
  disabled?: boolean;
  onChange: (imageUrl: string) => void;
  onUpload: (file: File) => Promise<string>;
  onUploadingChange?: (uploading: boolean) => void;
};

const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maximumImageSize = 10_000_000;

function uploadErrorMessage(reason: unknown) {
  if (reason instanceof AdminApiError) {
    if (reason.status === 401) return 'Your admin session has expired. Please sign in again.';
    if (reason.status === 403) return 'You are not authorized to upload images.';
    if (reason.status === 413) return 'Image exceeds the 10 MB limit. Choose a smaller file.';
    if (reason.status === 422) return 'The selected file is not a valid JPG, PNG, or WEBP image.';
    if (reason.status === 503) return 'Image storage is unavailable. Please try again later.';
    return `Image upload failed (HTTP ${reason.status}). Please try again.`;
  }
  return reason instanceof Error ? reason.message : 'Image upload failed. Please try again.';
}

export default function AdminLensImageUpload({
  imageUrl,
  disabled = false,
  onChange,
  onUpload,
  onUploadingChange,
}: AdminLensImageUploadProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPreview, setUploadPreview] = useState('');
  const [uploadedFilename, setUploadedFilename] = useState('');
  const [error, setError] = useState('');
  const previewUrl = uploadPreview || (imageUrl ? resolveCmsMediaUrl(imageUrl) ?? imageUrl : '');
  const savedFilename = imageUrl ? imageUrl.split(/[?#]/, 1)[0].split('/').pop() ?? '' : '';

  const selectImage = async (file?: File) => {
    if (!file) return;
    if (!allowedImageTypes.includes(file.type) || file.size > maximumImageSize) {
      setError('Choose a JPG, JPEG, PNG, or WEBP image up to 10 MB.');
      return;
    }

    const temporaryUrl = URL.createObjectURL(file);
    setUploadPreview(temporaryUrl);
    setUploading(true);
    onUploadingChange?.(true);
    setError('');
    try {
      onChange(await onUpload(file));
      setUploadedFilename(file.name);
    } catch (reason) {
      setError(uploadErrorMessage(reason));
    } finally {
      URL.revokeObjectURL(temporaryUrl);
      setUploadPreview('');
      setUploading(false);
      onUploadingChange?.(false);
    }
  };

  return <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 sm:col-span-2">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Image (optional)</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">JPG, JPEG, PNG, or WEBP (up to 10 MB)</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          ref={fileInput}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label="Choose lens image"
          disabled={disabled || uploading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void selectImage(file);
          }}
        />
        <button type="button" disabled={disabled || uploading}
          onClick={() => fileInput.current?.click()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-green)] disabled:cursor-not-allowed disabled:opacity-50">
          {uploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : previewUrl ? <ImagePlus className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
          {uploading ? 'Uploading...' : previewUrl ? 'Replace image' : 'Upload image'}
        </button>
        {imageUrl ? <button type="button" disabled={disabled || uploading}
          onClick={() => { onChange(''); setUploadedFilename(''); setError(''); }}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50">
          <Trash2 className="h-4 w-4" />Remove
        </button> : null}
      </div>
    </div>
    {previewUrl ? <img src={previewUrl} alt="Lens image preview" className="mt-4 h-40 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] object-cover sm:w-64" /> : <div className="mt-4 flex h-28 items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm text-[var(--text-secondary)]"><ImagePlus className="h-4 w-4" />No image selected</div>}
    {previewUrl ? <p className="mt-2 truncate text-xs text-[var(--text-secondary)]" title={uploadedFilename || savedFilename}>{uploadedFilename || savedFilename}</p> : null}
    {uploading ? <div className="mt-3" role="status"><p className="text-sm text-[var(--brand-green-dark)]">Uploading image...</p><progress aria-label="Image upload progress" className="mt-2 w-full accent-[var(--brand-green)]" /></div> : null}
    {error ? <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p> : null}
  </section>;
}
