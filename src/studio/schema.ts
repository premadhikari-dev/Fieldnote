import type { Task } from './intelligence'

const str = { type: 'string' }
const array = (items: object, minItems: number, maxItems: number) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
})
function record(names: string, other: Record<string, unknown> = {}) {
  const properties = {
    ...Object.fromEntries(
      names
        .split(' ')
        .filter(Boolean)
        .map((name) => [name, str]),
    ),
    ...other,
  }
  return { type: 'object', properties, required: Object.keys(properties) }
}
const plan = (count: number) =>
  record('positioning', {
    gaps: array(str, 0, 6),
    ideas: array(
      record('title customer need query intent angle context evidence', {
        topic: { type: 'integer', minimum: 0 },
      }),
      count,
      count,
    ),
  })
export const post = record('platform title keyword angle context body evidence tags extra category', {
  secondary: array(str, 1, 5),
})
const caption = record('title body', { factIds: array(str, 1, 20) })
// Small local models tend to reuse a generic paragraph when all platforms have the same shape.
export const shortFields = {
  Diigo: ['oneSentenceResourceDescription'],
  'Community post': ['businessAffiliation', 'practicalTip', 'questionForReaders'],
  Flipboard: ['oneSentenceAboutAnOverlookedDetail'],
} as const

export type Job = 'plan' | 'packet' | 'caption'
export function isArticleBatch(task: Task) {
  const platforms = (task.data as { platforms?: { platform: string }[] }).platforms
  return (
    !!platforms?.length &&
    platforms.every(({ platform }) => platform === 'Blogger' || platform === 'Medium')
  )
}

// Asking Gemini for separate paragraphs prevents a short summary from passing as a complete article.
const sectionedBody = record('', {
  introduction: {
    ...str,
    description:
      'Start with an action the reader can take right now using the owner’s practical tip. Show the overlooked mistake in 55 to 70 words. No general introduction.',
  },
  sections: array(
    record('', {
      heading: {
        ...str,
        description: 'Short, specific subheading in sentence case. Use the requested article structure.',
      },
      practicalAdvice: {
        ...str,
        description:
          'First paragraph, about 50 words. Teach one new thing. Start with a short, concrete sentence.',
      },
      example: {
        ...str,
        description:
          'Second paragraph, about 50 words. Show what this looks like in practice. Vary the form, such as a realistic mix-up or a line the reader could use.',
      },
      readerCheck: {
        ...str,
        description:
          'Third paragraph, about 50 words. Add a complication or exception the reader might face. Resolve it without repeating either earlier paragraph.',
      },
    }),
    5,
    5,
  ),
  takeaway: {
    ...str,
    description:
      'Close with a single next action tied to the source. Preserve any conditions. No summary or sales pitch. About 30 words.',
  },
})

export function responseSchema(task: Task, job: Job, local = false, structuredArticles = false) {
  if (job === 'plan') return plan((task.data as { count: number }).count)
  if (job === 'caption') return caption
  const platforms = (task.data as { platforms: { platform: string }[] }).platforms.map((p) => p.platform)
  if (local) {
    const prefixItems = platforms.map((platform) => {
      const fields =
        Object.hasOwn(shortFields, platform) && shortFields[platform as keyof typeof shortFields]
      const body = fields
        ? record(fields.join(' '))
        : platform === 'Google Business Profile'
          ? array(str, 4, 4)
          : ['Blogger', 'Medium'].includes(platform)
            ? record('introduction', {
                sections: array(record('heading practicalAdvice readerCheck'), 5, 5),
                takeaway: str,
              })
            : str
      return {
        ...post,
        properties: { ...post.properties, platform: { type: 'string', enum: [platform] }, body },
      }
    })
    return record('', {
      posts: { type: 'array', prefixItems, minItems: platforms.length, maxItems: platforms.length },
    })
  }
  const selected = {
    ...post,
    properties: {
      ...post.properties,
      platform: { type: 'string', enum: platforms },
      ...(structuredArticles && isArticleBatch(task)
        ? {
            body: sectionedBody,
            extra: {
              ...str,
              description:
                'For Blogger write one complete sentence of 12 to 18 words as the search description. For Medium write an original subtitle.',
            },
            title: { ...str, description: 'A natural headline in sentence case, under 60 characters.' },
          }
        : {}),
    },
  }
  return record('', { posts: array(selected, platforms.length, platforms.length) })
}
