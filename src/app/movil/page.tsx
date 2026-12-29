'use client'

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { createClient } from '@/lib/supabase'
import type { Barbero, CitaDesdeVista, Servicio } from '@/lib/types'
import { getHermosilloDateStr } from '@/lib/utils'
import { MovilSillaActiva } from '@/components/movil/MovilSillaActiva'
import { MovilCitaRow } from '@/components/movil/MovilCitaRow'
import { MovilResumenView } from '@/components/movil/MovilResumenView'
import { ThemeToggle } from '@/components/ThemeToggle'
import {
    Calendar,
    Wallet,
    Plus,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    MoreVertical,
    LogOut,
    Tablet,
    Volume2,
    VolumeX,
    CheckCircle2,
    RefreshCw,
    Mic,
} from 'lucide-react'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

const CheckOutModal = dynamic(
    () => import('@/components/CheckOutModal').then(m => m.CheckOutModal),
    { ssr: false }
)

const MovilNuevaCitaSheet = dynamic(
    () => import('@/components/movil/MovilNuevaCitaSheet').then(m => m.MovilNuevaCitaSheet),
    { ssr: false }
)

const VoiceChannelModal = dynamic(
    () => import('@/components/voice/VoiceChannelModal').then(m => m.VoiceChannelModal),
    { ssr: false }
)

export default function MovilBarberPage() {
    const router = useRouter()
    const supabase = useMemo(() => createClient(), [])

    const [barbero, setBarbero] = useState<Barbero | null>(null)
    const [checkingAuth, setCheckingAuth] = useState(true)
    const [tab, setTab] = useState<'agenda' | 'caja'>('agenda')
    const [fecha, setFecha] = useState<string>('')
    const [currentTime, setCurrentTime] = useState<Date>(() => new Date())

    const [citas, setCitas] = useState<CitaDesdeVista[]>([])
    const [servicios, setServicios] = useState<Servicio[]>([])
    const [loadingCitas, setLoadingCitas] = useState(false)
    const [showHistory, setShowHistory] = useState(false)

    const [checkoutCita, setCheckoutCita] = useState<CitaDesdeVista | null>(null)
    const [showNewCita, setShowNewCita] = useState(false)
    const [showVoice, setShowVoice] = useState(false)
    const [showMenu, setShowMenu] = useState(false)
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
    const [soundEnabled, setSoundEnabled] = useState(true)

    const audioRef = useRef<HTMLAudioElement | null>(null)
    const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const hoyStr = useMemo(() => getHermosilloDateStr(new Date()), [])

    // Initialize date, sound, clock, and barber session
    useEffect(() => {
        setFecha(getHermosilloDateStr(new Date()))
        const savedSound = localStorage.getItem('sound_enabled')
        if (savedSound !== null) setSoundEnabled(savedSound === 'true')

        try {
            const audio = new Audio('/notification/notification.mp3')
            audio.volume = 0.5
            audioRef.current = audio
        } catch {
            // Audio optional
        }

        const interval = setInterval(() => setCurrentTime(new Date()), 30000)
        return () => clearInterval(interval)
    }, [])

    useEffect(() => {
        const verifyAuth = async () => {
            const sessionStr = localStorage.getItem('barbero_session')
            if (!sessionStr) {
                setCheckingAuth(false)
                router.replace('/movil/login')
                return
            }

            let parsed: Barbero | null = null
            try {
                parsed = JSON.parse(sessionStr)
                if (!parsed?.id) throw new Error('Invalid session')
                setBarbero(parsed)
            } catch {
                localStorage.removeItem('barbero_session')
                setCheckingAuth(false)
                router.replace('/movil/login')
                return
            }

            try {
                const [barberoRes, serviciosRes] = await Promise.all([
                    (supabase.from('barberos').select('*').eq('id', parsed.id).single() as any),
                    supabase.from('servicios').select('*').eq('activo', true).order('precio'),
                ])

                if (barberoRes.error?.code === 'PGRST116' || (barberoRes.data && !barberoRes.data.activo)) {
                    localStorage.removeItem('barbero_session')
                    router.replace('/movil/login')
                    return
                }

                if (barberoRes.data) {
                    const merged = { ...parsed, ...barberoRes.data }
                    setBarbero(merged)
                    localStorage.setItem('barbero_session', JSON.stringify(merged))
                }
                if (serviciosRes.data) {
                    setServicios(serviciosRes.data as Servicio[])
                }
            } catch {
                // Keep cached session on transient network error
            } finally {
                setCheckingAuth(false)
            }
        }

        verifyAuth()
    }, [router, supabase])

    const cargarCitas = useCallback(async (showSpinner = false) => {
        if (!barbero?.id || !fecha) return
        if (showSpinner) setLoadingCitas(true)
        try {
            const { data, error } = await supabase
                .from('vista_citas_app')
                .select('*')
                .eq('barbero_id', barbero.id)
                .eq('fecha_cita_local', fecha)
                .order('timestamp_inicio_local', { ascending: true })

            if (error) throw error
            setCitas((data as CitaDesdeVista[]) || [])
        } catch (err) {
            console.error('Error cargando citas móvil:', err)
        } finally {
            setLoadingCitas(false)
        }
    }, [barbero?.id, fecha, supabase])

    useEffect(() => {
        cargarCitas(true)
    }, [cargarCitas])

    // Realtime subscription for the logged-in barber
    useEffect(() => {
        if (!barbero?.id) return
        const channel = supabase
            .channel(`citas-movil-${barbero.id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'citas', filter: `barbero_id=eq.${barbero.id}` },
                (payload) => {
                    if (payload.eventType === 'INSERT') {
                        const nueva = payload.new as any
                        if (soundEnabled && audioRef.current) {
                            audioRef.current.play().catch(() => {})
                        }
                        toast.info('Nueva cita asignada', {
                            description: nueva?.cliente_nombre || 'Cliente',
                        })
                    }
                    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
                    reloadTimerRef.current = setTimeout(() => cargarCitas(false), 350)
                }
            )
            .subscribe()

        return () => {
            if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
            supabase.removeChannel(channel)
        }
    }, [barbero?.id, cargarCitas, soundEnabled, supabase])

    const shiftFecha = (days: number) => {
        if (!fecha) return
        const d = new Date(`${fecha}T12:00:00-07:00`)
        d.setDate(d.getDate() + days)
        setFecha(getHermosilloDateStr(d))
    }

    const fechaLabel = useMemo(() => {
        if (!fecha) return '...'
        if (fecha === hoyStr) return 'Hoy'
        const hoyObj = new Date(`${hoyStr}T12:00:00-07:00`)
        const target = new Date(`${fecha}T12:00:00-07:00`)
        const diffDays = Math.round((target.getTime() - hoyObj.getTime()) / 86400000)
        if (diffDays === 1) return 'Mañana'
        if (diffDays === -1) return 'Ayer'
        return target.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
    }, [fecha, hoyStr])

    const citasActivas = useMemo(
        () =>
            citas
                .filter(c => c.estado === 'en_proceso' || c.estado === 'por_cobrar')
                .sort((a, b) => (a.estado === 'en_proceso' && b.estado !== 'en_proceso' ? -1 : 1)),
        [citas]
    )

    const citasProximas = useMemo(
        () => citas.filter(c => c.estado === 'en_espera' || c.estado === 'confirmada'),
        [citas]
    )

    const citasHistorial = useMemo(
        () => citas.filter(c => ['finalizada', 'no_show', 'cancelada'].includes(c.estado)),
        [citas]
    )

    const totalDia = useMemo(
        () =>
            citas
                .filter(c => c.estado === 'finalizada')
                .reduce((acc, c) => acc + (c.monto_pagado ?? c.servicio_precio ?? 0), 0),
        [citas]
    )

    const hasEnProceso = useMemo(() => citas.some(c => c.estado === 'en_proceso'), [citas])

    const toggleSound = () => {
        const next = !soundEnabled
        setSoundEnabled(next)
        localStorage.setItem('sound_enabled', String(next))
    }

    const handleLogout = async () => {
        try {
            await fetch('/api/auth/logout-barbero', { method: 'POST' })
        } catch {
            // Proceed with local logout even if network call fails
        }
        localStorage.removeItem('barbero_session')
        router.replace('/movil/login')
    }

    if (checkingAuth || !barbero) {
        return (
            <div className="min-h-dvh bg-background flex flex-col items-center justify-center gap-3">
                <div className="w-10 h-10 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Cargando Cholo Móvil
                </p>
            </div>
        )
    }

    return (
        <div className="min-h-dvh bg-background text-foreground flex flex-col">
            {/* Compact Sticky Header */}
            <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-lg border-b border-border px-4 py-2.5">
                <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <img
                            src="/logo-cholo.jpg"
                            alt="Logo"
                            className="w-8 h-8 rounded-lg object-cover border border-primary/30 shrink-0"
                        />
                        <div className="min-w-0">
                            <h1 className="text-sm font-black uppercase tracking-tight truncate leading-none">
                                {barbero.nombre.split(' ')[0]}
                            </h1>
                            <p className="text-[11px] font-bold tabular-nums text-primary mt-0.5 leading-none">
                                ${totalDia.toLocaleString('es-MX')} · {citasProximas.length} pend.
                            </p>
                        </div>
                    </div>

                    {/* Date Navigator + Menu */}
                    <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center rounded-xl border border-border bg-muted/60 h-9 overflow-hidden">
                            <button
                                type="button"
                                onClick={() => shiftFecha(-1)}
                                aria-label="Día anterior"
                                className="w-8 h-full flex items-center justify-center text-muted-foreground hover:text-foreground active:bg-muted"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setFecha(hoyStr)}
                                className="px-2 text-[11px] font-black uppercase tracking-wider text-foreground min-w-[54px] text-center"
                            >
                                {fechaLabel}
                            </button>
                            <button
                                type="button"
                                onClick={() => shiftFecha(1)}
                                aria-label="Día siguiente"
                                className="w-8 h-full flex items-center justify-center text-muted-foreground hover:text-foreground active:bg-muted"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={() => cargarCitas(true)}
                            aria-label="Actualizar"
                            className="w-9 h-9 rounded-xl border border-border bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-95"
                        >
                            <RefreshCw className={`w-4 h-4 ${loadingCitas ? 'animate-spin text-primary' : ''}`} />
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowMenu(true)}
                            aria-label="Más opciones"
                            className="w-9 h-9 rounded-xl border border-border bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-95"
                        >
                            <MoreVertical className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Scrollable Content */}
            <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-28">
                {tab === 'agenda' ? (
                    <div className="space-y-4">
                        {/* Signature: Active Chair Card(s) */}
                        {citasActivas.length > 0 && (
                            <div className="space-y-2.5">
                                {citasActivas.map(cita => (
                                    <MovilSillaActiva
                                        key={cita.id}
                                        cita={cita}
                                        currentTime={currentTime}
                                        onUpdated={() => cargarCitas(false)}
                                        onCheckout={(c) => setCheckoutCita(c)}
                                    />
                                ))}
                            </div>
                        )}

                        {/* Upcoming & Waiting Appointments */}
                        <section className="space-y-2.5">
                            <div className="flex items-center justify-between px-1">
                                <h2 className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                                    Próximas citas ({citasProximas.length})
                                </h2>
                            </div>

                            {loadingCitas ? (
                                <div className="space-y-2.5">
                                    {[1, 2, 3].map(i => (
                                        <div key={i} className="h-24 rounded-2xl border border-border bg-card/50 animate-pulse" />
                                    ))}
                                </div>
                            ) : citasProximas.length === 0 ? (
                                <div className="rounded-2xl border border-border bg-card/60 p-8 text-center">
                                    <CheckCircle2 className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                        Sin citas pendientes
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowNewCita(true)}
                                        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary/15 border border-primary/30 text-primary text-xs font-bold active:scale-95"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        Agregar Walk-in
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    {citasProximas.map(cita => (
                                        <MovilCitaRow
                                            key={cita.id}
                                            cita={cita}
                                            hasActiveChair={hasEnProceso}
                                            onUpdated={() => cargarCitas(false)}
                                            onCheckout={(c) => setCheckoutCita(c)}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Collapsible Completed / Cancelled History */}
                        {citasHistorial.length > 0 && (
                            <section className="pt-1">
                                <button
                                    type="button"
                                    onClick={() => setShowHistory(v => !v)}
                                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-border bg-muted/30 text-xs font-bold text-muted-foreground"
                                >
                                    <span>Completadas / Cerradas ({citasHistorial.length})</span>
                                    <ChevronDown
                                        className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`}
                                    />
                                </button>
                                {showHistory && (
                                    <div className="space-y-2 mt-2.5">
                                        {citasHistorial.map(cita => (
                                            <MovilCitaRow
                                                key={cita.id}
                                                cita={cita}
                                                hasActiveChair={hasEnProceso}
                                                onUpdated={() => cargarCitas(false)}
                                                onCheckout={(c) => setCheckoutCita(c)}
                                            />
                                        ))}
                                    </div>
                                )}
                            </section>
                        )}
                    </div>
                ) : (
                    <MovilResumenView
                        barbero={barbero}
                        citasDia={citas}
                        fechaLabel={fechaLabel}
                    />
                )}
            </main>

            {/* Bottom Navigation Bar (Thumb Zone) */}
            <nav
                aria-label="Navegación móvil"
                className="fixed bottom-0 inset-x-0 z-30 bg-background/95 backdrop-blur-lg border-t border-border pb-[env(safe-area-inset-bottom)]"
            >
                <div className="max-w-lg mx-auto h-16 px-3 grid grid-cols-4 items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setTab('agenda')}
                        className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                            tab === 'agenda'
                                ? 'text-primary bg-primary/10 font-black'
                                : 'text-muted-foreground font-semibold'
                        }`}
                    >
                        <Calendar className="w-4 h-4" />
                        <span className="text-[10px] uppercase tracking-wider">Agenda</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowVoice(true)}
                        className="h-11 rounded-xl border border-primary/30 bg-primary/10 text-primary font-black flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform"
                    >
                        <Mic className="w-4 h-4" />
                        <span className="text-[10px] uppercase tracking-wider">Voz</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowNewCita(true)}
                        className="h-11 rounded-xl bg-gradient-gold text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1 shadow-md active:scale-95 transition-transform"
                    >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Nueva</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setTab('caja')}
                        className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                            tab === 'caja'
                                ? 'text-primary bg-primary/10 font-black'
                                : 'text-muted-foreground font-semibold'
                        }`}
                    >
                        <Wallet className="w-4 h-4" />
                        <span className="text-[10px] uppercase tracking-wider">Caja</span>
                    </button>
                </div>
            </nav>

            {/* Checkout Modal (Reused) */}
            {checkoutCita && (
                <CheckOutModal
                    cita={checkoutCita}
                    isOpen={!!checkoutCita}
                    onClose={() => setCheckoutCita(null)}
                    onUpdate={() => setTimeout(() => cargarCitas(false), 250)}
                />
            )}

            {/* Quick Mobile Booking Sheet */}
            <MovilNuevaCitaSheet
                isOpen={showNewCita}
                onClose={() => setShowNewCita(false)}
                barberoId={barbero.id}
                sucursalId={barbero.sucursal_id || ''}
                servicios={servicios}
                citasHoy={citas}
                defaultFecha={fecha || hoyStr}
                onCitaCreada={() => cargarCitas(false)}
            />

            {/* Voice Action Channel */}
            <VoiceChannelModal
                isOpen={showVoice}
                onClose={() => setShowVoice(false)}
                context={{
                    barbero,
                    citas,
                    servicios,
                    fechaActual: fecha || hoyStr,
                    onRefresh: () => cargarCitas(false),
                    onOpenCheckout: (c) => setCheckoutCita(c),
                    onOpenNewCita: () => setShowNewCita(true),
                    onSwitchSection: (sec) => setTab(sec === 'agenda' ? 'agenda' : 'caja'),
                }}
            />

            {/* Options Menu Dialog */}
            <Dialog open={showMenu} onOpenChange={setShowMenu}>
                <DialogContent className="bg-background border-border rounded-3xl w-[90vw] max-w-xs p-5">
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-base font-black uppercase tracking-tight">
                            Opciones
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            {barbero.nombre}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2.5 py-2">
                        <div className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-border bg-muted/40">
                            <span className="text-xs font-bold">Tema</span>
                            <ThemeToggle />
                        </div>

                        <button
                            type="button"
                            onClick={toggleSound}
                            className="w-full flex items-center justify-between px-3 py-3 rounded-xl border border-border bg-muted/40 text-xs font-bold"
                        >
                            <span className="flex items-center gap-2">
                                {soundEnabled ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4" />}
                                Sonido de alertas
                            </span>
                            <span className={soundEnabled ? 'text-emerald-500' : 'text-muted-foreground'}>
                                {soundEnabled ? 'Activo' : 'Silencio'}
                            </span>
                        </button>

                        <Link
                            href="/tablet"
                            onClick={() => setShowMenu(false)}
                            className="w-full flex items-center gap-2.5 px-3 py-3 rounded-xl border border-border bg-muted/40 text-xs font-bold hover:border-primary/40"
                        >
                            <Tablet className="w-4 h-4 text-primary" />
                            <span>Cambiar a Versión Tablet</span>
                        </Link>

                        <button
                            type="button"
                            onClick={() => {
                                setShowMenu(false)
                                setShowLogoutConfirm(true)
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-bold"
                        >
                            <LogOut className="w-4 h-4" />
                            <span>Cerrar Sesión</span>
                        </button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Logout Confirmation */}
            <Dialog open={showLogoutConfirm} onOpenChange={setShowLogoutConfirm}>
                <DialogContent className="bg-background border-border rounded-3xl w-[90vw] max-w-xs p-5">
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-base font-black">¿Cerrar sesión?</DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            Deberás ingresar tu usuario y clave nuevamente.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex flex-row gap-2 pt-2">
                        <Button
                            variant="outline"
                            onClick={() => setShowLogoutConfirm(false)}
                            className="flex-1 h-11 rounded-xl text-xs font-bold"
                        >
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleLogout}
                            className="flex-1 h-11 rounded-xl text-xs font-bold"
                        >
                            Salir
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
