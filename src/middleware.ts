import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // 1. Proteger rutas /admin (excepto /admin/login)
    if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
        const adminSessionCookie = request.cookies.get('admin_session')
        
        // Si no hay cookie HTTP-Only de sesión admin, redirigir a /admin/login
        if (!adminSessionCookie?.value) {
            const loginUrl = new URL('/admin/login', request.url)
            loginUrl.searchParams.set('from', pathname)
            return NextResponse.redirect(loginUrl)
        }
    }

    // 2. Proteger rutas /tablet y /movil (excepto sus pantallas de login)
    if (
        (pathname.startsWith('/tablet') && pathname !== '/tablet/login') ||
        (pathname.startsWith('/movil') && pathname !== '/movil/login')
    ) {
        const barberoSessionCookie = request.cookies.get('barbero_session')
        
        // Si no hay cookie de barbero, redirigir al login correspondiente
        if (!barberoSessionCookie?.value) {
            const targetLogin = pathname.startsWith('/movil') ? '/movil/login' : '/tablet/login'
            const loginUrl = new URL(targetLogin, request.url)
            loginUrl.searchParams.set('from', pathname)
            return NextResponse.redirect(loginUrl)
        }
    }

    return NextResponse.next()
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for the ones starting with:
         * - api (API routes)
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico, logo-cholo.jpg, manifest.json (static assets)
         */
        '/admin/:path*',
        '/tablet/:path*',
        '/movil/:path*'
    ],
}
