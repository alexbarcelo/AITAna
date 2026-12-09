import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Question } from '../api/types'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'

/**
 * The question's grading aids (rubric-wide context, question context,
 * instructions, model answer, expected points), each collapsed by default:
 * wherever this shows up the focus is the student's answer, these are just
 * one click away when the grade needs checking. Used by the grading
 * overview's cell dialog and the submission page.
 */
export default function QuestionDetails({
  question,
  rubricContext,
}: {
  question: Question
  rubricContext?: string | null
}) {
  const sections: { label: string; content: ReactNode }[] = []
  if (rubricContext?.trim()) {
    sections.push({ label: 'Assignment context', content: <p className="whitespace-pre-wrap">{rubricContext}</p> })
  }
  if (question.context)
    sections.push({ label: 'Context', content: <p className="whitespace-pre-wrap">{question.context}</p> })
  sections.push({ label: 'Grading instructions', content: <p className="whitespace-pre-wrap">{question.rubric}</p> })
  if (question.model_answer) {
    sections.push({ label: 'Model answer', content: <p className="whitespace-pre-wrap">{question.model_answer}</p> })
  }
  if ((question.expected_points?.length ?? 0) > 0) {
    sections.push({
      label: 'Expected points',
      content: (
        <ul className="list-inside list-disc">
          {question.expected_points!.map((point, idx) => (
            <li key={idx}>{point}</li>
          ))}
        </ul>
      ),
    })
  }
  return (
    <div className="divide-y rounded-md border">
      {sections.map(({ label, content }) => (
        <Collapsible key={label} className="group/qd px-3 py-1.5">
          <CollapsibleTrigger className="flex w-full items-center gap-1 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground">
            <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/qd:rotate-90" />
            {label}
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1 pb-1 pl-4.5 text-sm text-muted-foreground">{content}</CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  )
}
