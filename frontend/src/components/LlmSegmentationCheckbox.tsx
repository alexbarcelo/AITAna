import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/**
 * Upload-form option for generic-document rubrics (`SEGMENTED_FORMATS`): ask
 * the active model where each answer starts right after conversion. Either
 * way nothing is graded until a professor confirms the segmentation.
 */
export default function LlmSegmentationCheckbox({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id="llm-segmentation" checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <div className="space-y-1">
        <Label htmlFor="llm-segmentation">LLM-assisted segmentation</Label>
        <p className="text-xs text-muted-foreground">
          Generic document: it&apos;s converted to text, then split into one answer per question. With this on, the
          active model suggests the split. Either way, you review it before anything is graded.
        </p>
      </div>
    </div>
  )
}
