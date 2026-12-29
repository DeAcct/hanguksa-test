import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

// The final directory includes copied public assets, fonts and lazily loaded routes.
function offline(): Plugin {
  return {
    name: 'recall-precache',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir) throw new Error('Missing build output')
      const worker = readFileSync('src/sw.js', 'utf8')
      const hash = createHash('sha256').update(worker)
      const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name !== 'sw.js')
        .map((e) => join(e.parentPath, e.name))
        .sort()
      const files = paths.map((path) => {
        const url = './' + path.slice(dir.length + 1).replaceAll('\\', '/')
        hash.update(url).update(readFileSync(path))
        return url
      })
      writeFileSync(
        join(dir, 'sw.js'),
        worker
          .replace('__VERSION__', hash.digest('hex').slice(0, 16))
          .replace('__ASSETS__', JSON.stringify(files)),
      )
    },
  }
}
export default defineConfig({ base: process.env.RECALL_BASE || '/', plugins: [vue(), offline()] })
