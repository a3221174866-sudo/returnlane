// The self-contained page is also useful on a laptop without a local server.
import { build } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
process.env.VITE_STATIC = 'true'
process.env.VITE_SHOWCASE = 'false'
const result = await build({
  build: {
    write: false,
    assetsInlineLimit: 200000,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const out = [result].flat()[0].output
const chunks = out.filter((item) => item.type === 'chunk')
const styles = out.filter((item) => item.fileName.endsWith('.css'))
if (chunks.length !== 1 || styles.length !== 1)
  throw Error('Expected exactly one script and stylesheet.')
const logo =
  'data:image/svg+xml;base64,' +
  readFileSync('public/mark.svg').toString('base64')
const script = chunks[0].code
  .replaceAll('./mark.svg', logo)
  .replace(/<\/script/gi, '<\\/script')
const html = readFileSync('index.html', 'utf8')
  .replace('./mark.svg', logo)
  .replace('</head>', () => '<style>' + styles[0].source + '</style></head>')
  .replace(
    /<script type="module".*?<\/script>/,
    () => '<script type="module">' + script + '</script>',
  )
mkdirSync('portable', { recursive: true })
writeFileSync('portable/ReturnLane.html', html)
