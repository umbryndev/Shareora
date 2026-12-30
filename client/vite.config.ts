import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import os from 'os'

function lanIpPlugin() {
  return {
    name: 'vite-plugin-lan-ip',
    configureServer(server: any) {
      server.middlewares.use('/api/network-ips', (req: any, res: any) => {
        const remoteAddr = req.socket?.remoteAddress || ''
        const isLoopback =
          remoteAddr === '127.0.0.1' ||
          remoteAddr === '::1' ||
          remoteAddr === '::ffff:127.0.0.1'
        if (!isLoopback) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Forbidden' }))
          return
        }

        const interfaces = os.networkInterfaces()
        const ips: string[] = []

        for (const name of Object.keys(interfaces)) {
          for (const net of interfaces[name] || []) {
            if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
              ips.push(net.address)
            }
          }
        }

        // Sort preferring standard private subnets: 192.168.x.x > 10.x.x.x > others
        ips.sort((a, b) => {
          if (a.startsWith('192.168.') && !b.startsWith('192.168.')) return -1
          if (!a.startsWith('192.168.') && b.startsWith('192.168.')) return 1
          if (a.startsWith('10.') && !b.startsWith('10.')) return -1
          if (!a.startsWith('10.') && b.startsWith('10.')) return 1
          return 0
        })

        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ ips, primaryIp: ips[0] || null }))
      })
    }
  }
}

// https://vite.dev/config/
const envDir = fileURLToPath(new URL('..', import.meta.url))
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '')
  const backendPort = env.PORT || '4000'
  const devPort = Number(env.VITE_DEV_PORT || 5173)
  return {
  envDir,
  plugins: [react(), tailwindcss(), lanIpPlugin()],
  server: {
    port: devPort,
    host: true,
    allowedHosts: env.VITE_ALLOWED_HOSTS
      ? env.VITE_ALLOWED_HOSTS.split(',').map((h) => h.trim()).filter(Boolean)
      : undefined,
    proxy: {
      // Proxy REST session APIs to signaling backend
      '/api': {
        target: `http://localhost:${backendPort}`,
        changeOrigin: true,
        bypass(req) {
          if (req.url === '/api/network-ips') {
            return false; // Handle with lanIpPlugin
          }
        }
      },
      // Proxy WebSocket signaling and fallback relay chunks
      '/ws': {
        target: `ws://localhost:${backendPort}`,
        ws: true,
        rewriteWsOrigin: true,
      }
    }
  }
  }
})
