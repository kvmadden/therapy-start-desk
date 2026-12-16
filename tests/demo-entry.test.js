import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import assert from 'node:assert/strict'

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const mount = '/demos/glp1-start-desk'
const endpoint = 'https://kvmadden.com/api/demo?product=glp1-start-desk&path='

test('the library entry with either slash form and its children use the private app', () => {
  // The deployed wildcard does not match an empty path after a trailing slash.
  for (const [source, tail] of [[mount, ''], [mount + '/', ''], [mount + '/:path*', ':path*']]) {
    assert.equal(config.rewrites.find(rule => rule.source === source)?.destination, endpoint + tail, source)
  }
  // Host redirects take precedence over rewrites. Sign-in, assets and in-app requests must stay here.
  const paths = config.redirects.find(rule => rule.source.startsWith('/:path'))
  assert.ok(paths.source.startsWith('/:path('))
  const publicRoute = new RegExp('^/' + paths.source.slice('/:path'.length) + '$')
  for (const tail of ['', '/', '/_sign', '/_enter', '/assets/main.js']) {
    assert.equal(publicRoute.test(mount + tail), false, tail)
  }
  for (const path of ['/index.html', '/other/page', mount + '-other']) {
    assert.equal(publicRoute.test(path), true, path)
  }
})
