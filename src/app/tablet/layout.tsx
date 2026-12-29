import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
    title: 'Cholo Barber | Tablet',
    description: 'Estación de trabajo, agenda y canal de voz para barberos',
    manifest: '/manifest-tablet.json',
    appleWebApp: {
        capable: true,
        statusBarStyle: 'black-translucent',
        title: 'Cholo Tablet',
    },
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: dark)', color: '#0A0A0A' },
        { media: '(prefers-color-scheme: light)', color: '#FAFAFA' },
    ],
}

export default function TabletLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return children
}
