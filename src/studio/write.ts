import { clean, type Business, type Topic } from './source'
import { formats, metadata, plainGoogle, fit, type Metadata } from './channels'
export { formats }
export type Draft = Metadata & {
  legacyName?: string
  style?: number
  variation?: number
  articleType?: string
  evidence?: string
  title: string
  keyword: string
  secondary: string
  angle: string
  context: string
  url: string
  body: string
}
const end = (s: string) => (!s || /[.!?]$/.test(s) ? s : s + '.')
const sentence = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1)
const words = (s: string) =>
  s
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter(
      (w) =>
        w.length > 2 &&
        !/^(the|for|our|are|you|and|with|your|from|this|that|has|can|all|each|into|more|its|their|they|have|will|about|was|how|what|why|who|when|where|offers|offer|also|get|but|out|use)$/.test(
          w,
        ),
    ) || []
const unique = (a: string[]) => [...new Set(a.filter(Boolean))]
const lines = (s: string) =>
  s
    .split(/\n+|(?<=[.!?])\s+/)
    .map(clean)
    .filter(Boolean)
const titleText = (s: string) =>
  s
    .replace(/[-:;–—]+/g, ' ')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
// Match decision points in the supplied evidence, independent of industry.
const cues = [
  [
    /\b(size|dimensions?|fit|measurements?|length|width|sizes)\b/i,
    'Fit and dimensions',
    'Which measurements should you check first?',
    'Measure the space or item you have in mind. Compare those numbers with the listed dimensions and ask how much clearance you need.',
  ],
  [
    /\b(beginner[s]?|introductory|first time|no experience|starter)\b/i,
    'Getting started',
    'What do you need on your first visit?',
    'Ask what is provided and what you need to bring. Check whether you need any experience before you start.',
  ],
  [
    /\b(deliver[yies]+|shipping|pickup|pick up|dispatch)\b/i,
    'Delivery and collection',
    'How will your order reach you?',
    'Check the delivery area and the cutoff for your preferred date. If you need a particular arrival time, confirm it before ordering.',
  ],
  [
    /\b(materials?|fabric|cotton|wood|leather|ceramic|wool|recycled)\b/i,
    'Materials and care',
    'How will you care for it?',
    'Think about how often you will use it and where you will keep it. Ask which care instructions apply to the material you choose.',
  ],
  [
    /\b(custom|bespoke|personalized|tailored|made to order)\b/i,
    'Personal preferences',
    'What can you personalize?',
    'Bring an example of what you like. Point out the details you want to keep and ask which parts you can change.',
  ],
  [
    /\b(integrations?|integrates?|sync|api|automate|automation|workflow)\b/i,
    'Everyday workflow',
    'Where does it fit into your workflow?',
    'Take one task you repeat each week. Walk through it from the first input to the final handoff and check which steps still need your attention.',
  ],
  [
    /\b(bookings?|book|appointment[s]?|schedule|reservations?|sessions?|classes|workshops?)\b/i,
    'Planning a visit',
    'What should you confirm before booking?',
    'Choose a date and a backup time. Check how long to allow, where to go and what happens if you need to reschedule.',
  ],
  [
    /\b(ingredients?|menu|flavou?rs?|dietary|vegan|dishes|cakes?)\b/i,
    'Choosing from the menu',
    'Which details matter when ordering?',
    'Start with the number of people you are ordering for and their preferences. Ask about portions and available choices before you decide.',
  ],
  [
    /\b(plans?|pricing|monthly|subscription[s]?|packages?)\b/i,
    'Comparing options',
    'What does each option include?',
    'List the features you expect to use regularly. Compare what is included with what you would need to add separately.',
  ],
] as const
export function draft(
  b: Business,
  t: Topic,
  version: number,
  format: number,
  googleStyle?: number,
): Draft {
  const raw = clean(t.name)
  const question = /\?$/.test(raw)
  const topic = question ? 'this question' : raw.replace(/^[A-Z](?=[a-z])/, (s) => s.toLowerCase())
  const short = titleText(raw)
  const local = b.area && !raw.toLowerCase().includes(b.area.toLowerCase()) ? ' in ' + b.area : ''
  const audience =
    b.audience &&
    !/^(People looking for|Parents and caregivers exploring|Beginners interested in) /i.test(b.audience)
      ? ' for ' + b.audience
      : ''
  const keys = words(raw)
  const rank = (s: string) => words(s).filter((w) => keys.includes(w)).length
  const facts = unique([
    ...lines(t.detail),
    ...lines(b.notes)
      .filter(
        (s) =>
          rank(s) > 0 ||
          !b.topics.some((other) => other !== t && words(other.name).some((w) => words(s).includes(w))),
      )
      .sort((a, c) => rank(c) - rank(a)),
  ]).map(end)
  const matches = cues.filter(([re]) => re.test(raw + ' ' + (t.detail || facts[0] || '')))
  const index = b.topics.indexOf(t)
  const options: { angle: string; q: string; tip: string }[] = matches.map(([, angle, q, tip]) => ({
    angle,
    q,
    tip,
  }))
  const general = [
    {
      angle: 'Customer priorities',
      q: 'What matters most to you?',
      tip: 'Start with the outcome you want. Pick one requirement you cannot compromise on and ask how it would be handled in your situation.',
    },
    {
      angle: 'Comparing choices',
      q: 'How do you compare your options?',
      tip: 'Give each business the same example and ask what is included. Compare the answers side by side, including any extras you would need.',
    },
    {
      angle: 'First conversation',
      q: 'What should you ask first?',
      tip: 'Describe what you have already tried and what you would like to change. Ask for an example that matches your situation and a clear next step.',
    },
  ]
  options.push(...general.slice(index % 3), ...general.slice(0, index % 3))
  const { angle, q, tip } = options[version % options.length]
  const anchor = titleText(topic + local)
  const headlines: Record<string, string> = {
    'Fit and dimensions': 'How do you find the right size for ' + anchor + '?',
    'Getting started': 'What do beginners need for ' + anchor + '?',
    'Delivery and collection': 'How can you plan ahead when ordering ' + anchor + '?',
    'Materials and care': 'How do you care for ' + anchor + '?',
    'Personal preferences': 'Which details can you personalize with ' + anchor + '?',
    'Everyday workflow': 'How could ' + anchor + ' change your daily workflow?',
    'Planning a visit': 'What should you check before booking ' + anchor + '?',
    'Choosing from the menu': 'How do you choose ' + anchor + ' for a group?',
    'Comparing options': 'What is included with ' + anchor + '?',
    'Customer priorities':
      'Could ' + anchor + ' work for ' + (b.audience ? titleText(b.audience) : 'you') + '?',
    'Comparing choices': 'How do you compare options for ' + anchor + '?',
    'First conversation': 'What should you ask ' + titleText(b.name) + ' about ' + anchor + '?',
  }
  // Prefer an answerable question about an actual feature over a general prompt.
  const feature = facts
    .filter((f) => lines(t.detail).map(end).includes(f) || rank(f) > 0)
    .flatMap((f) => {
      const match = f.match(
        /\b(includes?|comes? with|made (?:of|from)|designed for|integrates? with|covers?|supports?|specializes? in)\s+([^.!?]{3,65})[.!]?$/i,
      )
      if (!match || /\b(you|your|our|we|they|this|it|that)\b/i.test(match[2])) return []
      const detail = titleText(match[2])
      const verb = match[1].toLowerCase()
      const focus = /made/.test(verb)
        ? 'materials'
        : /designed/.test(verb)
          ? 'audience'
          : /integrate/.test(verb)
            ? 'integration'
            : 'inclusions'
      const headline =
        focus === 'materials'
          ? 'How is ' + detail + ' used in ' + anchor + '?'
          : focus === 'audience'
            ? 'What does ' + anchor + ' offer ' + detail + '?'
            : focus === 'integration'
              ? 'How does ' + anchor + ' work with ' + detail + '?'
              : 'Can you expect ' + detail + ' with ' + anchor + '?'
      return [{ headline, detail, answer: f }]
    })[version]
  const specific = !question && feature && feature.headline.length <= 110 ? feature : undefined
  const title = question ? sentence(short) + '?' : specific?.headline || headlines[angle]
  const context = question
    ? 'Answer “' + raw + '” for ' + (b.audience || 'readers') + local + '.'
    : 'Help ' + (b.audience || 'people') + local + ' evaluate ' + topic + '. ' + q
  const keyword = clean(raw.replace(/[?!.]+$/, '') + (local ? ' ' + b.area : ''))
  const secondary = unique([
    audience ? topic + audience : '',
    ...facts
      .flatMap((f) =>
        Array.from(
          f.matchAll(/\b(?:includes?|with|using|made of|for|features?|offers?) ([\p{L} ]{4,45})/giu),
          (m) => m[1].trim(),
        ),
      )
      .filter((s) => s.split(' ').length <= 5)
      .slice(0, 2),
    !question && local ? topic + ' near ' + b.area : '',
    b.name + ' ' + (question ? short : topic),
  ])
    .filter((s) => s !== keyword)
    .join(', ')
  if (specific) facts.unshift(...facts.splice(facts.indexOf(specific.answer), 1))
  const first = facts.slice(0, 2).join(' '),
    extra = facts.slice(2, 5).join(' ')
  const intro = question ? raw : sentence(topic) + audience + local + ' at ' + b.name
  const lead = question ? raw : version % 2 ? 'Considering ' + topic + local + '?' : end(intro)
  const cta = question ? 'Learn more from ' + b.name + '.' : 'Explore ' + topic + ' with ' + b.name + '.'
  const join = (...p: string[]) => p.filter(Boolean).join('\n\n')
  const link = cta + '\n' + t.url
  const style = googleStyle ?? (index + version) % 5
  const practical = tip.split(/(?<=[.!?])\s+/)
  const notesByAngle: Record<string, string> = {
    'Getting started':
      'Before you spend money on supplies, ask what you’ll actually use the first time. It’s also worth checking whether you’ll have something to take home that day or whether there’s another step to arrange.',
    'Fit and dimensions':
      'A measurement on its own can be misleading. Check where you took it from, mark both ends and take a photo with the tape still in place. It’s a lot easier to spot a mismatch before you order.',
    'Delivery and collection':
      'A dispatch date tells you when an order leaves, not when it arrives. If you’re working around a birthday or another fixed date, ask which date you’ve been given and how to confirm it.',
    'Materials and care':
      'Think about the last time you had to clean or store something similar. What took longer than you expected? Ask about that specific step while you’re looking at materials.',
    'Personal preferences':
      'Two people can look at the same reference photo and notice different things. Mark the part you want to keep, then add a short note about what you’d change.',
    'Everyday workflow':
      'Try a less obvious example as well. What happens if a detail changes halfway through the task? Find out who sees the change and whether someone has to enter it twice.',
    'Planning a visit':
      'If your day is tightly scheduled, check when you need to arrive and when you can expect to leave. The time on a booking doesn’t always tell you how long to set aside.',
    'Choosing from the menu':
      'A shared order is easier to plan when you know which choices everyone wants to try. Make a short list before you ask about quantities, especially if people are sharing different dishes.',
    'Comparing options':
      'Start with what you used last month. Mark anything you needed only once. If that one extra is the reason you’re considering a larger package, ask how else you could cover it.',
  }
  const compare =
    notesByAngle[angle] ||
    'If you’re weighing two options, ask the same question about both. It’s easier to spot a difference when you have a particular use in mind.'
  const questions = [
    'What matters most in your situation?',
    'What will you need to arrange yourself?',
    'Which details would change your decision?',
  ]
  const bullets = (items: string[]) => items.map((x) => '• ' + x).join('\n')
  const close =
    'If you’re unsure, tell ' + b.name + ' what you have in mind and ask about ' + topic + '.'
  const variations = [
    join(lead, first, q + ' ' + tip, extra, compare),
    join(
      end(intro),
      bullets(facts.length > 1 ? facts.slice(0, 3) : [...facts, ...practical]),
      q,
      compare,
    ),
    join(lead, first, 'Before you decide', bullets(questions), tip),
    join(title, first, tip, extra, compare),
    join(q, end(intro), compare, first, tip),
  ]
  let google = plainGoogle(variations[style])
  if (google.length + close.length < 598)
    google = join(
      google,
      style === 2
        ? compare
        : 'It helps to be specific when you ask about ' +
            topic +
            '. Instead of asking whether everything is included, name the part you’re counting on and ask how it works.',
    )
  if (google.length + close.length < 598)
    google = join(
      google,
      'Write down one thing you absolutely need and one thing you could do without. Take that short list with you when you ask about the details.',
    )
  google = fit(plainGoogle(join(fit(google, Math.max(620, 990 - close.length)), close)), 1000)
  const sections = [
    google,
    join(
      end(intro),
      first,
      q,
      tip,
      extra,
      'Questions to take to ' + b.name,
      '• What would you recommend' +
        (audience || ' for someone new to ' + topic) +
        '?\n• Which details should I confirm in advance?\n• What is included and what would I need to arrange myself?',
      link,
    ),
    join(q, end(intro), first, tip, 'What would you add to the list?', t.url),
    join(
      'Hello,',
      question ? raw + ' ' + first : 'This week we’re looking at ' + topic + local + '. ' + first,
      q + ' ' + tip,
      extra,
      link,
      'Thanks for reading,\n' + b.name,
    ),
    join(end(intro), first, extra, 'Website\n' + t.url),
    join(end(intro) + ' ' + (facts[0] || q), tip),
    join(
      question
        ? raw + ' '
        : 'For anyone considering ' + topic + local + ', ' + q[0].toLowerCase() + q.slice(1),
      tip,
      'I’m sharing this on behalf of ' + b.name + '. ' + first,
      'What would you want to know before deciding?',
    ),
    join(q, compare, first, tip, extra, 'The detail worth asking about', questions[1], link),
    join(first || end(intro), q),
    [title, end(intro), first || q, q, tip, extra || compare, cta]
      .map((line) => '• ' + line.replace(/\s+/g, ' '))
      .join('\n'),
    join(first || lead, 'Something to think about', tip, q, t.url),
  ]
  const body = sections[format]
  const meta = metadata(
    format,
    {},
    keyword,
    secondary,
    body,
    raw,
    format === 9 ? join(end(intro), first, tip, compare) : context,
  )
  return {
    ...meta,
    style: format === 0 ? style : undefined,
    title,
    angle,
    context: specific ? context + ' Highlight ' + specific.detail + '.' : context,
    keyword,
    secondary,
    url: t.url,
    body,
  }
}
