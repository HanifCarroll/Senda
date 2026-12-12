import { HeadContent, Scripts, createRootRoute, useRouterState } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'
import { initSendaAnalytics, trackPageview } from '@/lib/analytics'
import styles from '../styles.css?url'
import { productName } from '@/lib/brand'
import { brandAssetVersion, brandColors } from '../../core/brand.js'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: `${productName} · Turn interviews into BPMN process diagrams` },
      { name: 'description', content: 'Turn process interviews into evidence-backed BPMN 2.0 diagrams with Senda’s built-in AI, Claude, or ChatGPT—every step links back to the exact quote.' },
      { name: 'theme-color', content: brandColors.ink },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: productName },
      { property: 'og:title', content: `${productName} · Turn interviews into BPMN process diagrams` },
      { property: 'og:description', content: 'Turn process interviews into evidence-backed BPMN 2.0 diagrams with Senda’s built-in AI, Claude, or ChatGPT—every step links back to the exact quote.' },
      { property: 'og:image', content: `https://senda.hanifcarroll.com/brand/social-card.png?v=${brandAssetVersion}` },
      { property: 'og:image:width', content: '1200' }, { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Senda · From process interviews to clear diagrams' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: `/favicon.ico?v=${brandAssetVersion}`, sizes: 'any' },
      { rel: 'icon', href: `/favicon.svg?v=${brandAssetVersion}`, type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: `/apple-touch-icon.png?v=${brandAssetVersion}`, sizes: '180x180' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
    scripts: [
      {
        defer: true,
        src: 'https://static.cloudflareinsights.com/beacon.min.js',
        'data-cf-beacon': '{"token": "9fa1f0dc54d249bbbff4ae6133a9ed8b"}',
      },
    ],
  }),
  shellComponent: RootDocument,
})

function AnalyticsBridge() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  useEffect(() => {
    initSendaAnalytics(import.meta.env.VITE_POSTHOG_KEY)
    trackPageview(pathname)
  }, [pathname])
  return null
}

function RootDocument({ children }: { children: ReactNode }) {
  return <html lang="en"><head><HeadContent /></head><body><AnalyticsBridge />{children}<Scripts /></body></html>
}
