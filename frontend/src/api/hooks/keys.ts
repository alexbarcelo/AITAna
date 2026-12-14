/** Root query keys, one per resource. Invalidating a root refetches every
 * query under it (lists, details, counts), so mutations use these. */
export const qk = {
  students: ['students'],
  courses: ['courses'],
  editions: ['editions'],
  rubrics: ['rubrics'],
  submissions: ['submissions'],
  batches: ['batches'],
  llmModels: ['llm', 'models'],
  decisionModels: ['llm', 'decision-models'],
} as const
