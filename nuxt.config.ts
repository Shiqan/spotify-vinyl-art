const THEME_BOOT_SCRIPT = `(function(){try{var s=localStorage.getItem('vinyl-theme-preference');var d=s==='dark'||((!s||s==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',d?'#171513':'#F4EFE6');if(localStorage.getItem('vinyl-has-cached-archive')==='1')document.documentElement.dataset.hasArchive='true';}catch(e){}})();`

export default defineNuxtConfig({
  compatibilityDate: '2025-03-01',
  devtools: { enabled: false },

  ssr: true,

  experimental: {
    appManifest: false,
  },

  nitro: {
    preset: 'cloudflare-module',
    prerender: {
      routes: ['/'],
    },
  },

  css: [
    '@fontsource/cormorant-garamond/400.css',
    '@fontsource/cormorant-garamond/500.css',
    '@fontsource/cormorant-garamond/600.css',
    '@fontsource/source-serif-4/400.css',
    '@fontsource/source-serif-4/400-italic.css',
    '@fontsource/source-serif-4/500.css',
    '~/assets/css/main.css',
  ],

  app: {
    head: {
      htmlAttrs: {
        lang: 'en',
      },
      title: 'How Your Years Sounded — Archival Vinyl Art from Your Listening History',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        {
          name: 'description',
          content:
            'Turn your Spotify streaming history into a 300-DPI archival vinyl print—parsed locally in your browser with zero uploads.',
        },
        { name: 'theme-color', content: '#F4EFE6' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
      script: [
        {
          innerHTML: THEME_BOOT_SCRIPT,
          tagPosition: 'head',
        },
      ],
    },
  },

  typescript: {
    strict: true,
  },

  // Workaround for @nuxt/vite-builder@4.7.1 passing deprecated Vite 8 `css.devSourcemap`
  hooks: {
    'vite:extendConfig'(config) {
      const devSourcemap = config.css?.devSourcemap
      if (devSourcemap !== undefined) {
        delete config.css!.devSourcemap
        const mutableConfig = config as { dev?: { sourcemap?: boolean | { css?: boolean } } }
        mutableConfig.dev ??= {}
        const existing = mutableConfig.dev.sourcemap
        mutableConfig.dev.sourcemap = {
          ...(typeof existing === 'object' ? existing : {}),
          css: devSourcemap,
        }
      }
    },
  },
})
