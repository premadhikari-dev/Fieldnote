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
export const directions = [
  'Write a local Google update.',
  'Blogger. Write a complete, well-structured article for the chosen article type.',
  'LinkedIn. Offer a professional perspective with a specific observation and its practical implications. Invite a thoughtful response.',
  'Substack. Write a complete newsletter letter that feels personal and useful. Use the title for the subject line. Open with a greeting, give one clear takeaway grounded in the supplied material, and close naturally. Length can vary to fit the idea. No invented personal stories. Supply a subtitle in extra and 2 to 5 tags.',
  'Directory listing. Write two or three factual sentences in third person. Start with the exact business name, service and supplied location. Include customer preparation instructions if relevant. Include one concrete detail and any relevant conditions. No we, our, you, sales pitch, environmental benefit or call to action.',
  'Diigo. Write one sentence describing the linked resource for someone saving it for later. Focus on the documented process, leaving common mistakes to Flipboard. No overview of the company. Supply 2 to 6 searchable tags.',
  'Community post. Start by disclosing your connection using We at followed by the business name. Explain the specific action in practicalTip. Close with a question about how others handle it. Do not ask if the reader forgot something. No pitch, contact request or invented personal story.',
  'Medium. Write a complete, well-structured independent essay for the chosen article type. Use a different opening, examples and structure from Blogger.',
  'Flipboard. Write one or two short sentences. Lead with a specific overlooked detail or mistake a reader can avoid. Do not repeat the bookmark or start with the business name. Suggest a relevant Magazine name in extra.',
  'SlideShare. Body must be 6 to 8 separate slides, one line per slide separated by newlines. Each line needs a heading and a useful point. No slide numbers. Provide a presentation description in extra, a category in category and 3 to 8 tags.',
  'Tumblr. Write a short conversational text post with short paragraphs, a memorable detail and a closing thought. Supply 3 to 8 discovery tags.',
]
export const articleTypes = [
  { id: 'auto', label: 'Choose automatically' },
  { id: 'informational', label: 'Informational guide' },
  { id: 'listicle', label: 'Listicle' },
  { id: 'howto', label: 'How-to guide' },
  { id: 'comparison', label: 'Comparison' },
  { id: 'qa', label: 'Question and answer' },
] as const
export type ArticleType = (typeof articleTypes)[number]['id']
export const isArticleFormat = (index: number) => index === 1 || index === 7
export function articleTypeLabel(type: string | undefined) {
  return articleTypes.find((item) => item.id === type)?.label || 'Choose automatically'
}
export function resolveArticleType(
  requested: string | undefined,
  idea: { title?: string; angle?: string; query?: string; need?: string } = {},
  seed = 0,
): Exclude<ArticleType, 'auto'> {
  if (requested && requested !== 'auto' && articleTypes.some((item) => item.id === requested))
    return requested as Exclude<ArticleType, 'auto'>
  const text = [idea.title, idea.angle, idea.query, idea.need].join(' ').toLowerCase()
  if (
    /\b(listicle|checklist|tips|ways|ideas|questions|mistakes|reasons|things to know|list of)\b/.test(
      text,
    )
  )
    return 'listicle'
  if (/\b(how to|how do|how can|steps?|prepare|set up|setup|start|begin|choose|plan)\b/.test(text))
    return 'howto'
  if (
    /\b(vs\.?|versus|compare|comparison|difference|better|alternatives?|options?|pros and cons)\b/.test(
      text,
    )
  )
    return 'comparison'
  const cycle = ['informational', 'listicle', 'howto', 'comparison', 'qa'] as const
  return cycle[Math.abs(seed || 0) % cycle.length]
}
export function articleDirection(index: number, type: string) {
  const structures: Record<string, string> = {
    informational:
      'Open with a short introduction that states the question and why it matters. Develop the answer in four to six sections with short standalone subheadings and two or three paragraphs under each. Include a concrete practical detail grounded in the supplied material and close with a brief takeaway.',
    listicle:
      'Open with a short introduction explaining what the list covers. Then give five to seven numbered items. Start each item on its own line with a number and period such as "1." followed by a short descriptive heading, then two paragraphs of real substance for that item. Keep the numbering sequential and close with a brief takeaway.',
    howto:
      'Open with a short introduction. Present four to six practical steps in order. Each step needs a short standalone heading and two or three paragraphs explaining what to do and why. Close with a brief takeaway.',
    comparison:
      'Open with the decision the reader faces. Compare two or three options under short standalone subheadings with several paragraphs each, using the same criteria for each option, explain who each option suits, and close with a practical recommendation grounded in the supplied material.',
    qa: 'Open with a short introduction. Answer five to seven real customer questions. Use each question as a short standalone subheading followed by a direct answer and then two paragraphs of detail. Close with a brief takeaway.',
  }
  const chosen = structures[type] ? type : 'informational'
  return (
    'Article type: ' +
    articleTypeLabel(chosen) +
    '. ' +
    structures[chosen] +
    ' Write an original, publishable article. Each section should solve a different part of the reader’s problem. Carry a realistic hypothetical example through the piece. Use specifics such as what to compare, a sample correction, a common mix-up and how to resolve it. Avoid fictional customer stories and claims about how the business operates. Use plain text paragraphs with blank lines between them and short standalone lines for subheadings. Do not use markdown symbols, links, hashtags, emojis, all caps headings or planning notes. Do not print the title again in the body. Write 700 to 1000 words in the article body. Aim for 800 words, with five headings and about 145 words per section. Give readers a useful reason to read each paragraph. Vary examples and avoid mechanical transitions. Under each heading show one different check or example. Keep roles clear. Never promise that staff will check, correct, notify or approve anything unless documented. Skip generic reassurance and conclusions that merely repeat the opening. Do not put unsupported numbers in titles or prose. List numbers at the start of a line are fine for list and step items. ' +
    (index === 1
      ? 'Blogger should be a searchable practical guide. Supply a search description in extra as a complete sentence of 12 to 18 words under 150 characters. Give a practical answer without starting with Learn or Discover. Supply 3 to 8 comma separated labels in tags.'
      : 'Medium should read as an independent editorial piece. Open on a specific dilemma. Use a different perspective, headings and examples from Blogger. Supply a subtitle in extra and 1 to 5 Medium topics as tags.')
  )
}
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
export function googleDirection(style: number, hasTip = false) {
  return [
    styleRules[style],
    'Write 600 to 1000 characters including spaces, aiming for 800. Write about 135 words in four short paragraphs separated by blank lines. Start with ' +
      (hasTip ? 'practicalTip in plain words' : 'a specific practical tip from the facts') +
      '. Give one reason, a concrete example and a documented next step. Never replace specific instructions with advice to check everything. Avoid guarantee language. Use the supplied location naturally once when relevant. Sound like a knowledgeable person at this business speaking to one local customer. Use familiar words, contractions when natural and one gentle next step. No invented anecdotes, slogans, generic introductions, formulaic questions, hype, keyword stuffing, markdown, hashtags, emojis, em dashes, phone numbers, signatures, watermarks or AI attribution.',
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
// Cutting a search description mid-clause leaves broken copy in the export.
function articleExtra(value: string, body: string, keyword: string, limit: number) {
  if (value && value.length <= limit) return value
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
  for (const text of [value, ...body.split(/\n+/).slice(0, 4)]) {
    const sentences = Array.from(segmenter.segment(text), (s) => s.segment.trim())
    const usable = sentences.find((s) => s.length >= 35 && s.length <= limit && /[.?!]["'”’]?$/.test(s))
    if (usable) return usable
  }
  return keyword.length <= limit ? keyword : ''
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
    result.extra = isArticleFormat(i)
      ? articleExtra((raw.extra || '').trim(), body, keyword, i === 1 ? 150 : 250)
      : fit((raw.extra || (i === 8 ? topic : context)).trim(), i === 9 ? 1700 : 250)
  }
  if (fields.category) result.category = raw.category || 'Education'
  return result
}
