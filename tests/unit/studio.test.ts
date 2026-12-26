import { describe, it, expect } from 'vitest'
import { draft, formats } from '../../src/studio/write'
import { publicUrl, type Business } from '../../src/studio/source'

const profile = (name: string, detail: string): Business => ({
  name: 'Oak Lane',
  area: 'York',
  site: 'https://oak.example/',
  notes: '',
  audience: '',
  topics: [{ name, detail, url: 'https://oak.example/catalog' }],
})
describe('Website based drafts', () => {
  it.each([
    ['Letterpress classes', 'The beginner class covers ink mixing.', 'Getting started'],
    ['Inventory software', 'Sync stock across stores in one workflow.', 'Everyday workflow'],
    ['Birthday cakes', 'Choose from the seasonal flavors.', 'Choosing from the menu'],
    ['Curtains', 'Measure the width before ordering.', 'Fit and dimensions'],
    ['Translation', 'Our team translates literary fiction.', 'Customer priorities'],
    ['Furnace repair', 'Book a visit online.', 'Planning a visit'],
  ])('follows evidence for %s', (name, detail, angle) => {
    const b = profile(name, detail)
    const d = draft(b, b.topics[0], 0, 0)
    expect(d.angle).toBe(angle)
    expect(d.body).toContain(detail)
    expect(d.keyword).toContain(name)
    expect(d.title).toContain('York')
    expect(d.title).not.toMatch(/[-:;—]/)
    expect(draft(b, b.topics[0], 1, 0).title).not.toBe(d.title)
    if (!name.includes('Furnace'))
      expect(JSON.stringify(d)).not.toMatch(/hvac|furnace|air conditioning|heating/i)
  })
  it('turns a specific feature into a question and answers it', () => {
    const b = profile('Printmaking', 'The workshop includes ink and paper.')
    const d = draft(b, b.topics[0], 0, 0)
    expect(d.title).toContain('ink and paper')
    expect(d.body).toContain('The workshop includes ink and paper.')
  })
  it('separates offerings and preserves target links', () => {
    const b = profile('Ballet lessons', 'Classes cover footwork.')
    b.topics.push({ name: 'Jazz', detail: 'Jazz sessions include improvisation.', url: b.site })
    b.notes = 'Jazz is for returning dancers.'
    b.audience = 'adult learners'
    const drafts = formats.map((_, i) => draft(b, b.topics[0], 0, i))
    expect(new Set(drafts.map((d) => d.body)).size).toBe(formats.length)
    for (const d of drafts) {
      expect(d.body).not.toMatch(/jazz|improvisation|returning/i)
      expect(d.url).toBe(b.topics[0].url)
      expect(d.context).toContain('adult learners')
    }
  })
  it('uses a supplied question without wrapping it in another question', () => {
    const b = profile('When do doors open?', 'Doors open at noon.')
    expect(draft(b, b.topics[0], 0, 0).title).toBe('When do doors open?')
  })
  it('rejects nonpublic or credential bearing addresses', () => {
    for (const url of [
      'javascript:alert(1)',
      'http://localhost',
      'https://user:key@example.com',
      'http://127.0.0.1',
    ])
      expect(() => publicUrl(url)).toThrow()
    expect(publicUrl('store.example/classes#intro')).toBe('https://store.example/classes')
  })
})
