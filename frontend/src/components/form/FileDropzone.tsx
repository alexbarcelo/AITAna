'use client'

import { FileText, Upload, X } from 'lucide-react'
import { useDropzone, type Accept } from 'react-dropzone'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** `.pdf,.docx` -> react-dropzone's `{mime: [ext]}`; extensions alone work too. */
function toAccept(extensions: string[]): Accept {
  return { 'application/octet-stream': extensions, ...Object.fromEntries(extensions.map((e) => [mimeFor(e), [e]])) }
}

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.csv': 'text/csv',
  '.ipynb': 'application/x-ipynb+json',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.md': 'text/markdown',
  '.txt': 'text/plain',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
}
function mimeFor(ext: string) {
  return MIME[ext] ?? 'application/octet-stream'
}

function size(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * The one way to pick a file: click or drag and drop, with the accepted
 * extensions listed, the chosen file shown (name, size) and a remove button.
 * A file of another type is refused with a message instead of being picked.
 * `extensions` are dotted and lowercase (`['.pdf', '.docx']`).
 */
export default function FileDropzone({
  file,
  onChange,
  extensions,
  id,
  className,
}: {
  file: File | null
  onChange: (file: File | null) => void
  extensions: string[]
  id?: string
  className?: string
}) {
  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    multiple: false,
    accept: toAccept(extensions),
    // The `accept` map is a hint to the OS picker; the extension is what we trust.
    validator: (f) =>
      extensions.some((e) => f.name.toLowerCase().endsWith(e))
        ? null
        : { code: 'file-invalid-type', message: `Expected ${extensions.join(', ')}` },
    onDrop: (accepted) => {
      if (accepted[0]) onChange(accepted[0])
    },
  })
  const rejected = fileRejections[0]

  return (
    <div className={cn('space-y-2', className)}>
      <div
        {...getRootProps()}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center text-sm transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
          isDragActive && 'border-primary bg-accent',
        )}
      >
        <input id={id} {...getInputProps()} />
        <Upload className="size-5 text-muted-foreground" />
        <p>
          <span className="font-medium text-primary">Choose a file</span>
          <span className="text-muted-foreground"> or drop it here</span>
        </p>
        <p className="font-mono text-xs text-muted-foreground">{extensions.join('  ')}</p>
      </div>
      {file && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate">{file.name}</span>
          <span className="text-xs text-muted-foreground">{size(file.size)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6"
            aria-label="Remove file"
            onClick={() => onChange(null)}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
      {rejected && (
        <p role="alert" className="text-xs text-destructive">
          {rejected.file.name}: {rejected.errors[0]?.message}
        </p>
      )}
    </div>
  )
}
