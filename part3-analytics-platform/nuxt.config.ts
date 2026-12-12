import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 高德 Key 统一放在仓库根的 config/amap.json（已 gitignore），模板见 config/amap.example.json。
// webApiKey 供浏览器加载高德 JS API，webServiceKey 供服务端调用逆地理编码；环境变量仍可覆盖。
function readAmapConfig(): { webServiceKey?: string; webApiKey?: string } {
  const candidates = [
    resolve(process.cwd(), '../config/amap.json'),
    resolve(process.cwd(), 'config/amap.json'),
  ]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    try {
      return JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return {}
    }
  }
  return {}
}

const amapConfig = readAmapConfig()

export default defineNuxtConfig({
  ssr: true,
  devServer: {
    port: Number(process.env.PORT || 4000),
    host: process.env.HOST || '0.0.0.0'
  },
  app: {
    head: {
      title: 'SDG6 Aqua Civic Observatory',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'SDG6 water quality analytics dashboard with AMAP, LLM insight and LSTM orchestration.' }
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Noto+Serif+SC:wght@500;700;900&display=swap' }
      ]
    }
  },
  css: [],
  runtimeConfig: {
    public: {
      amapWebKey: process.env.AMAP_WEB_KEY || process.env.AMAP_KEY || amapConfig.webApiKey || ''
    }
  },
  nitro: {
    experimental: {
      wasm: true
    }
  },
  compatibilityDate: '2026-07-23'
});
