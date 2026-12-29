import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
    title: 'Cholo Barber | Móvil',
    description: 'Agenda rápida, cobro y resumen del día para barberos',
    manifest: '/manifest-movil.json',
    appleWebApp: {
        capable: true,
        statusBarStyle: 'black-translucent',
        title: 'Cholo Móvil',
    },
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: dark)', color: '#050608' },
        { media: '(prefers-color-scheme: light)', color: '#FAFAFA' },
    ],
}

export default function MovilLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return children
}
