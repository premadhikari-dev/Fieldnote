// Preserve the numeric slots used by existing saved work.
export const formats = [
  'Google Business Profile',
  'Blogger',
  'LinkedIn',
  'Substack',
  'Directory listing',
  'Diigo',
  'Community post',
  'Medium',
  'Flipboard',
  'SlideShare',
  'Tumblr',
] as const
export const legacyNames: Record<number, string> = {
  1: 'Blog article',
  3: 'Newsletter',
  5: 'Social bookmark',
}
export const minimumWords = [18, 300, 35, 45, 20, 8, 30, 180, 8, 30, 30]
export const directions = [
  'Write a local Google update.',
  'Blogger. Write a 350 to 600 word article. Answer the query early, add useful subheadings, tradeoffs and a concrete example. Supply a search description in extra under 150 characters and 3 to 8 comma separated labels in tags.',
  'LinkedIn. Offer a professional perspective with a specific observation and its practical implications. Invite a thoughtful response.',
  'Substack. Write a 180 to 350 word email letter. Use the title for the subject. Give one useful takeaway and a natural closing. No invented personal stories. Supply a subtitle in extra and 2 to 5 tags.',
  'Describe this business accurately in third person, highlighting the relevant offering, customers and verified service area if known.',
  'Diigo. Write a 20 to 70 word bookmark description, explaining what the linked page helps someone do. Supply 2 to 6 searchable tags.',
  'Give practical help in a conversational voice. Disclose the business affiliation, invite discussion and avoid sales pitches or impersonating customers.',
  'Medium. Write a 300 to 550 word independent essay around a tension, concrete observation or surprising question. Use a different opening, examples and structure from Blogger. Supply a subtitle in extra and 1 to 5 Medium topics as tags.',
  'Flipboard. Write only a 25 to 65 word personal editorial caption for a link Flip. Give readers a reason to open the page. Suggest a relevant Magazine name in extra.',
  'SlideShare. Body must be 6 to 8 separate slides, one line per slide separated by newlines. Each line needs a heading and a useful point. No slide numbers. Provide an 80 to 150 word presentation description in extra, a category in category and 3 to 8 tags.',
  'Tumblr. Write a short 60 to 160 word conversational text post with short paragraphs, a memorable detail and a closing thought. Supply 3 to 8 discovery tags.',
]
export type Metadata = { tags?: string; extra?: string; category?: string }
export const fieldNames: Record<number, Partial<Record<keyof Metadata, string>>> = {
  1: { extra: 'Search description', tags: 'Labels' },
  3: { extra: 'Email subtitle', tags: 'Tags' },
  5: { tags: 'Bookmark tags' },
  7: { extra: 'Subtitle', tags: 'Topics (up to five)' },
  8: { extra: 'Suggested magazine' },
  9: { extra: 'Presentation description', category: 'Suggested category', tags: 'Tags' },
  10: { tags: 'Tags' },
}
export const bodyLabels: Record<number, string> = {
  0: 'Google update',
  1: 'Article',
  3: 'Letter',
  5: 'Bookmark description',
  7: 'Story',
  8: 'Link caption',
  9: 'Slide outline',
  10: 'Text post',
}
export const googleStyles = [
  'Problem and solution',
  'Feature highlights',
  'Practical checklist',
  'Customer question',
  'A useful comparison',
]
export const styleRules = [
  'Describe a specific problem, why it matters and a practical next step. Use short, connected paragraphs.',
  'Show what two or three documented features mean in everyday use. Use short separate bullet lines with • and a concrete benefit. If no features are documented, list things to check instead.',
  'Open with a real decision. Include a skimmable checklist of three practical points with • bullets and a short close.',
  'Answer one natural customer question directly in plain speech. Include a concrete example without claiming that it happened.',
  'Explain a real tradeoff between two possible choices or priorities, who each suits and one useful question to ask.',
]
export function googleDirection(style: number) {
  return [
    styleRules[style],
    'Write 600 to 1000 characters including spaces, aiming for about 800. Sound like a knowledgeable person at this business speaking to one local customer. Use familiar words, contractions when natural and one gentle next step. No invented anecdotes, slogans, generic introductions, formulaic questions, hype, keyword stuffing, markdown, hashtags, emojis, em dashes, phone numbers, signatures, watermarks or AI attribution.',
  ].join(' ')
}
export function plainGoogle(text: string) {
  return text
    .replace(
      /(?:^|\n)\s*(?:generated|created|written|powered|drafted)\s+(?:by|with)\s+(?:an? )?(?:AI|ChatGPT|Gemini|Fieldnote|OpenAI|Claude)\b[^\n]*/gi,
      '',
    )
    .replace(
      /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200b-\u200f\ufe0e\ufe0f\u2060\ufeff\u20e3]/gu,
      '',
    )
    .replace(/[ \t]*[—–]+[ \t]*/g, ', ')
    .replace(/[,;]\s*([.!?])/g, '$1')
    .replace(/;/g, ',')
    .replace(/(?:^|\s)#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
export function fit(text: string, max: number) {
  if (text.length <= max) return text
  const prefix = text.slice(0, max - 1)
  const stop = Math.max(
    prefix.lastIndexOf('. '),
    prefix.lastIndexOf('? '),
    prefix.lastIndexOf('.\n'),
    prefix.lastIndexOf('?\n'),
  )
  return stop > max * 0.65
    ? prefix.slice(0, stop + 1)
    : prefix
        .replace(/\s+\S*$/, '')
        .trim()
        .replace(/[,.!?]$/, '') + '.'
}
export function metadata(
  i: number,
  raw: Metadata,
  keyword: string,
  secondary: string,
  body: string,
  topic: string,
  context: string,
) {
  const fields = fieldNames[i] || {}
  const result: Metadata = {}
  if (fields.tags)
    result.tags = [
      ...new Set(
        (raw.tags || [keyword, secondary].join(','))
          .split(/[,\n]+/)
          .map((t) => t.trim().replace(/^#/, ''))
          .filter(Boolean),
      ),
    ]
      .slice(0, i === 7 || i === 3 ? 5 : i === 5 ? 6 : 8)
      .join(', ')
  if (fields.extra) {
    const fallback = i === 8 ? topic : i === 1 ? body.split('\n')[0] : context
    result.extra = fit((raw.extra || fallback).trim(), i === 1 ? 150 : i === 9 ? 1700 : 250)
  }
  if (fields.category) result.category = raw.category || 'Education'
  return result
}
