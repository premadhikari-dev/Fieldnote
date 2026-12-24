import { build } from 'vite'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const owner = process.argv.includes('--owner')
const dir = owner ? 'dist/owner' : 'dist/share'
const { output } = await build({
  configLoader: 'native',
  mode: owner ? 'owner' : 'portable',
  build: { write: false },
})
const js = output.filter((x) => x.type === 'chunk')
if (js.length !== 1) throw Error('Expected one portable script')
const asset = (ext) => output.find((x) => x.fileName.endsWith(ext)).source
const license = readFileSync('node_modules/fflate/LICENSE', 'utf8')
const page = asset('.html')
  .replace(/<script [^>]*src=[^>]+><\/script>/, '')
  .replace(/<link [^>]*\.css"[^>]*>/, () => '<style>' + asset('.css') + '</style>')
  .replace(
    '</body>',
    () =>
      '<script>/* ' +
      license +
      ' */\n' +
      js[0].code.replace(/<\/script/gi, '<\\/script') +
      '</script></body>',
  )
if (!page.includes('<style>') || /<script [^>]*src=/.test(page)) throw Error('Unbundled release')
if (!owner) {
  const forbidden = ['canva.com/', 'share.google/']
  if (existsSync('private/catalog.json')) {
    const catalog = JSON.parse(readFileSync('private/catalog.json', 'utf8'))
    for (const client of Object.values(catalog.CLIENTS))
      forbidden.push(client.name, client.phone, client.site)
    for (const post of catalog.STARTER_POSTS) forbidden.push(post.title)
  }
  const lower = page.toLowerCase()
  if (forbidden.some((s) => s && lower.includes(s.toLowerCase())))
    throw Error('Private data in portable build')
}
mkdirSync(dir, { recursive: true })
const path = join(dir, owner ? 'GMB Planner - Owner.html' : 'GMB Planner.html')
writeFileSync(path, page)
console.log(path, Buffer.byteLength(page), 'bytes')
