import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LANDING_DIR = path.resolve(__dirname, '../release/landing')

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
}

/** 本地开发时将 release/landing 挂载到 /landing/，与生产 nginx.conf 保持一致 */
function landingDevMiddleware(): Plugin {
  return {
    name: 'flow-landing-dev-middleware',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || ''
        const qIdx = rawUrl.indexOf('?')
        const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl
        const search = qIdx >= 0 ? rawUrl.slice(qIdx) : ''

        if (pathname === '/landing') {
          res.statusCode = 302
          res.setHeader('Location', `/landing/${search}`)
          res.end()
          return
        }
        if (!pathname.startsWith('/landing/')) {
          next()
          return
        }

        const rel = decodeURIComponent(pathname.slice('/landing/'.length))
        const targetRel = rel === '' ? 'voice-paradigm-prototype.html' : rel
        const resolved = path.resolve(LANDING_DIR, targetRel)

        if (!resolved.startsWith(LANDING_DIR + path.sep) && resolved !== LANDING_DIR) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }

        const filePath =
          fs.existsSync(resolved) && fs.statSync(resolved).isFile()
            ? resolved
            : path.join(LANDING_DIR, 'voice-paradigm-prototype.html')

        if (!fs.existsSync(filePath)) {
          next()
          return
        }

        const ext = path.extname(filePath).toLowerCase()
        const stat = fs.statSync(filePath)
        const contentType = MIME_TYPES[ext] || 'application/octet-stream'

        res.setHeader('Content-Type', contentType)
        res.setHeader('Accept-Ranges', 'bytes')

        const range = req.headers.range
        if (range) {
          const match = /bytes=(\d*)-(\d*)/.exec(range)
          if (match) {
            const start = match[1] ? Number(match[1]) : 0
            const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1
            if (start >= stat.size || start > end) {
              res.statusCode = 416
              res.setHeader('Content-Range', `bytes */${stat.size}`)
              res.end()
              return
            }
            res.statusCode = 206
            res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
            res.setHeader('Content-Length', String(end - start + 1))
            fs.createReadStream(filePath, { start, end }).pipe(res)
            return
          }
        }

        res.statusCode = 200
        res.setHeader('Content-Length', String(stat.size))
        fs.createReadStream(filePath).pipe(res)
      })
    },
  }
}

/**
 * 生产构建启用 VITE_MEDIA_CDN_BASE 时，跳过已由 CDN 托管的重型公共媒体目录（避免把 ~1.9GB 拷贝进 dist/），
 * 同时保留根目录静态文件、brand-logos 与 CSS url() 直接引用的 craft-assets。
 */
const CDN_OFFLOAD_PUBLIC_DIRS = new Set([
  'eyecandy-assets',
  'vs-assets',
  'homepage-assets',
  'glossary-assets',
  'home-showcase',
  'home-reels',
  'models',
  'skill-covers',
])

function selectivePublicCopyPlugin(cdnBase: string): Plugin {
  const publicDir = path.resolve(__dirname, 'public')
  let outDir = path.resolve(__dirname, 'dist')
  return {
    name: 'flow-selective-public-copy',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (!cdnBase || !fs.existsSync(publicDir)) return
      for (const entry of fs.readdirSync(publicDir, { withFileTypes: true })) {
        if (entry.isDirectory() && CDN_OFFLOAD_PUBLIC_DIRS.has(entry.name)) continue
        const src = path.join(publicDir, entry.name)
        const dst = path.join(outDir, entry.name)
        fs.cpSync(src, dst, { recursive: true })
      }
    },
  }
}

const HAS_CDN_BASE = Boolean(String(process.env.VITE_MEDIA_CDN_BASE || '').trim())

export default defineConfig({
  plugins: [
    react(),
    landingDevMiddleware(),
    ...(HAS_CDN_BASE ? [selectivePublicCopyPlugin(String(process.env.VITE_MEDIA_CDN_BASE || '').trim())] : []),
  ],
  build: {
    copyPublicDir: !HAS_CDN_BASE,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        ws: true,
        timeout: 600000,
        proxyTimeout: 600000,
      },
    }
  }
})
