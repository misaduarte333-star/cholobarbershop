'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Lock, User, Smartphone, AlertCircle, LogIn } from 'lucide-react'

export default function MovilLoginPage() {
    const router = useRouter()
    const [usuario, setUsuario] = useState('')
    const [password, setPassword] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        const session = localStorage.getItem('barbero_session')
        if (session) {
            try {
                const parsed = JSON.parse(session)
                if (parsed?.id) {
                    router.replace('/movil')
                }
            } catch {
                localStorage.removeItem('barbero_session')
            }
        }
    }, [router])

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        if (loading) return

        setLoading(true)
        setError('')

        try {
            const res = await fetch('/api/auth/login-barbero', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ usuario: usuario.trim(), password }),
            })

            const data = await res.json()

            if (!res.ok) {
                setError(data.error || 'Usuario o contraseña incorrectos')
                return
            }

            if (data.success && data.user) {
                localStorage.setItem('barbero_session', JSON.stringify(data.user))
                router.replace('/movil')
            }
        } catch {
            setError('Error de conexión. Verifica tu red.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <main className="min-h-dvh flex flex-col justify-between px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-background text-foreground relative overflow-hidden">
            {/* Ambient subtle radial light */}
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_0%,rgba(212,175,55,0.12)_0%,transparent_70%)]" />

            {/* Top bar */}
            <header className="relative z-10 flex items-center justify-between">
                <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card/60 text-xs font-semibold text-muted-foreground hover:text-foreground active:scale-95 transition-all"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Inicio
                </Link>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-primary/25 bg-primary/10 text-[10px] font-bold uppercase tracking-widest text-primary">
                    <Smartphone className="w-3 h-3" />
                    Móvil
                </span>
            </header>

            {/* Center Form */}
            <div className="relative z-10 w-full max-w-sm mx-auto my-auto py-6">
                <div className="flex flex-col items-center mb-7">
                    <div className="w-16 h-16 rounded-2xl border border-primary/40 overflow-hidden mb-4 shadow-[0_0_25px_rgba(212,175,55,0.2)]">
                        <img
                            src="/logo-cholo.jpg"
                            alt="Cholo Barbershop"
                            className="w-full h-full object-cover scale-110"
                        />
                    </div>
                    <h1 className="font-display font-black text-2xl tracking-tight text-center">
                        Cholo <span className="text-gradient-gold">Móvil</span>
                    </h1>
                    <p className="text-xs text-muted-foreground mt-1">
                        Acceso rápido para barberos
                    </p>
                </div>

                <form
                    onSubmit={handleLogin}
                    className="rounded-2xl border border-border bg-card/80 backdrop-blur-md p-5 space-y-4 shadow-xl"
                >
                    <div className="space-y-1.5">
                        <label
                            htmlFor="movil-usuario"
                            className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block"
                        >
                            Usuario
                        </label>
                        <div className="relative flex items-center">
                            <User className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none" />
                            <input
                                id="movil-usuario"
                                type="text"
                                value={usuario}
                                onChange={(e) => setUsuario(e.target.value)}
                                placeholder="Tu usuario de barbero"
                                autoComplete="username"
                                autoCapitalize="none"
                                required
                                className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-muted/60 border border-border text-sm font-medium text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor="movil-password"
                            className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block"
                        >
                            Clave
                        </label>
                        <div className="relative flex items-center">
                            <Lock className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none" />
                            <input
                                id="movil-password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Ingresa tu clave"
                                autoComplete="current-password"
                                required
                                className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-muted/60 border border-border text-sm font-medium text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                            />
                        </div>
                    </div>

                    {error && (
                        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full h-12 rounded-xl bg-gradient-gold text-black font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-60 transition-all shadow-md"
                    >
                        {loading ? (
                            <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                        ) : (
                            <>
                                <span>Entrar</span>
                                <LogIn className="w-4 h-4" />
                            </>
                        )}
                    </button>
                </form>
            </div>

            {/* Footer */}
            <footer className="relative z-10 text-center">
                <Link
                    href="/tablet/login"
                    className="text-xs text-muted-foreground hover:text-primary transition-colors"
                >
                    ¿Usas tablet? Ir a Estación Tablet →
                </Link>
            </footer>
        </main>
    )
}
