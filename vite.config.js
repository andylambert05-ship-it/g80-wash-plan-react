import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { garageRelease } from './src/utils/release.js'

// Deployed commit, injected at build time. The deploy workflow builds from a
// checkout of the pushed commit, so this always matches what's live — same
// source of truth the SW cache version uses.
let commit = 'dev'
try { commit = execSync('git rev-parse --short HEAD').toString().trim() } catch {}

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url),'utf8')).version
const release = garageRelease(packageVersion,process.env.GITHUB_RUN_NUMBER)

const base = '/g80-wash-plan-react/'

// List every built asset in the service worker so one online visit is enough to
// work offline.
function precacheAssets() {
  let assets = [], out = 'dist'
  return {
    name: 'precache-assets',
    apply: 'build',
    writeBundle(options, bundle) {
      out = options.dir
      assets = Object.keys(bundle).filter(f => f.startsWith('assets/')).map(f => base + f)
    },
    closeBundle() {
      const file = out + '/sw.js', source = readFileSync(file, 'utf8')
      if (!source.includes('const ASSETS = []')) throw new Error('sw.js: ASSETS placeholder not found')
      writeFileSync(file, source.replace('const ASSETS = []', 'const ASSETS = ' + JSON.stringify(assets)))
    },
  }
}

export default defineConfig({
  plugins: [react(), precacheAssets()],
  base,
  define: {
    __COMMIT__: JSON.stringify(commit),
    __GARAGE_RELEASE__: JSON.stringify(release),
  },
})
