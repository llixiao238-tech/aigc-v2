import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LANDING_DIR = path.resolve(__dirname, '../release/landing')
const RESOURCES_DIR = path.resolve(__dirname, '../src/main/resources')

const DEBUG_PROMPT_FILES: Record<string, string> = {
  director: 'director.txt',
  fastOps: 'fast_ops.txt',
  memoryCompact: 'memory_compact.txt',
  staticLegacy: 'static_legacy.txt',
}

const DEBUG_SKILL_FILES: Record<string, string> = {
  s1: 's1.md',
  s2: 's2.md',
  s3: 's3.md',
  's3/acting': 's3_acting.md',
  s4: 's4.md',
  's4/action': 's4_action.md',
  's4/repair': 's4_repair.md',
}

/** 本地开发直写 flow-prompts 与 flow-skills（免重启 Java 后端即可实时自动保存并触发热加载） */
function flowDebugDocsDevMiddleware(): Plugin {
  return {
    name: 'flow-debug-docs-dev-middleware',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || ''
        const pathname = rawUrl.split('?')[0]
        if (pathname !== '/__flow-debug/docs') {
          next()
          return
        }

        if (req.method === 'GET') {
          const prompts: Record<string, string> = {}
          const promptFiles: Record<string, string> = {}
          for (const [key, file] of Object.entries(DEBUG_PROMPT_FILES)) {
            const p = path.join(RESOURCES_DIR, 'flow-prompts', file)
            prompts[key] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').trim() : ''
            promptFiles[key] = `src/main/resources/flow-prompts/${file}`
          }
          const skills: Record<string, string> = {}
          const skillFiles: Record<string, string> = {}
          for (const [key, file] of Object.entries(DEBUG_SKILL_FILES)) {
            const p = path.join(RESOURCES_DIR, 'flow-skills', file)
            skills[key] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').trim() : ''
            skillFiles[key] = `src/main/resources/flow-skills/${file}`
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ writable: fs.existsSync(RESOURCES_DIR), prompts, skills, promptFiles, skillFiles }))
          return
        }

        if (req.method === 'PUT') {
          let raw = ''
          req.on('data', (chunk) => {
            raw += chunk
          })
          req.on('end', () => {
            try {
              const body = JSON.parse(raw || '{}') as { kind?: string; id?: string; content?: string }
              const kind = (body.kind || '').trim().toLowerCase()
              const id = (body.id || '').trim()
              let targetPath = ''
              let relPath = ''
              if (kind === 'prompt' && DEBUG_PROMPT_FILES[id]) {
                targetPath = path.join(RESOURCES_DIR, 'flow-prompts', DEBUG_PROMPT_FILES[id])
                relPath = `src/main/resources/flow-prompts/${DEBUG_PROMPT_FILES[id]}`
              } else if (kind === 'skill' && DEBUG_SKILL_FILES[id]) {
                targetPath = path.join(RESOURCES_DIR, 'flow-skills', DEBUG_SKILL_FILES[id])
                relPath = `src/main/resources/flow-skills/${DEBUG_SKILL_FILES[id]}`
              } else {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json; charset=utf-8')
                res.end(JSON.stringify({ error: '无效的文档标识' }))
                return
              }
              const text = String(body.content ?? '').replace(/\r\n/g, '\n')
              const finalText = text.endsWith('\n') ? text : `${text}\n`
              fs.mkdirSync(path.dirname(targetPath), { recursive: true })
              fs.writeFileSync(targetPath, finalText, 'utf8')
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.end(
                JSON.stringify({
                  ok: true,
                  kind,
                  id,
                  path: relPath,
                  savedAt: Date.now(),
                  chars: finalText.trim().length,
                }),
              )
            } catch (err) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : '写入失败' }))
            }
          })
          return
        }

        next()
      })
    },
  }
}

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
    flowDebugDocsDevMiddleware(),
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
