'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { createClient } from '@/lib/supabase'
import { cambiarEstadoCita } from '@/lib/citas-actions'
import { useVoiceChannel } from '@/hooks/useVoiceChannel'
import {
    loadCustomVoiceActions,
    resolveVoiceCommand,
    type VoiceActionContext,
} from '@/lib/voice-actions'
import {
    formato12h,
    formatToHermosilloISO,
    getHermosilloDateStr,
    getHermosilloMins,
} from '@/lib/utils'
import type { Barbero, CitaDesdeVista, EstadoCita, Servicio } from '@/lib/types'
import {
    Bluetooth,
    Calendar,
    CheckCircle2,
    Clock,
    DollarSign,
    LayoutGrid,
    Mic,
    MicOff,
    Plus,
    Radio,
    RefreshCw,
    Scissors,
    Sparkles,
    TrendingUp,
    UserCheck,
    Volume2,
    VolumeX,
    Wallet,
    Zap,
} from 'lucide-react'
import { toast } from 'sonner'

const TabletNuevaCitaModal = dynamic(
    () => import('@/components/TabletNuevaCitaModal').then((m) => m.TabletNuevaCitaModal),
    { ssr: false }
)

const CheckOutModal = dynamic(
    () => import('@/components/CheckOutModal').then((m) => m.CheckOutModal),
    { ssr: false }
)

const VoiceChannelModal = dynamic(
    () => import('@/components/voice/VoiceChannelModal').then((m) => m.VoiceChannelModal),
    { ssr: false }
)

interface VoiceFeedItem {
    id: string
    time: string
    transcript: string
    reply: string
    source: 'ai_agent' | 'local' | 'error'
}

const ESTADO_LABELS: Record<EstadoCita, { label: string; cls: string }> = {
    confirmada: { label: 'Confirmada', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    en_espera: { label: 'En Sucursal', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
    en_proceso: { label: 'En Silla', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
    por_cobrar: { label: 'Por Cobrar', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    finalizada: { label: 'Finalizada', cls: 'bg-muted text-muted-foreground border-border' },
    cancelada: { label: 'Cancelada', cls: 'bg-destructive/15 text-destructive border-destructive/30' },
    no_show: { label: 'No Show', cls: 'bg-destructive/15 text-destructive border-destructive/30' },
}

export default function TabletTableroPage() {
    const router = useRouter()
    const supabase = useMemo(() => createClient(), [])

    const [barbero, setBarbero] = useState<Barbero | null>(null)
    const [citas, setCitas] = useState<CitaDesdeVista[]>([])
    const [servicios, setServicios] = useState<Servicio[]>([])
    const [loading, setLoading] = useState(true)
    const [now, setNow] = useState<Date>(() => new Date())
    const [wakeLockActive, setWakeLockActive] = useState(false)

    // Modals
    const [isNewCitaOpen, setIsNewCitaOpen] = useState(false)
    const [checkoutCita, setCheckoutCita] = useState<CitaDesdeVista | null>(null)
    const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false)
    const [creatingQuickId, setCreatingQuickId] = useState<string | null>(null)

    // Voice & AI Agent state
    const [ttsEnabled, setTtsEnabled] = useState(true)
    const [aiProcessing, setAiProcessing] = useState(false)
    const [voiceFeed, setVoiceFeed] = useState<VoiceFeedItem[]>([])
    const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const {
        isSupported,
        isSecure,
        permissionState,
        isListening,
        continuousMode,
        transcript,
        interimTranscript,
        error: voiceError,
        audioDevices,
        selectedDeviceId,
        setSelectedDeviceId,
        refreshAudioDevices,
        requestPermission,
        startListening,
        stopListening,
        speak,
    } = useVoiceChannel('es-MX')

    const hoyStr = useMemo(() => getHermosilloDateStr(now), [now])

    // Live clock every 15s
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 15000)
        return () => clearInterval(id)
    }, [])

    // Screen Wake Lock (kiosk always-on)
    useEffect(() => {
        let lock: WakeLockSentinel | null = null
        const acquire = async () => {
            try {
                if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
                    lock = await navigator.wakeLock.request('screen')
                    setWakeLockActive(true)
                }
            } catch {
                setWakeLockActive(false)
            }
        }
        acquire()
        const onVis = () => {
            if (document.visibilityState === 'visible') acquire()
        }
        document.addEventListener('visibilitychange', onVis)
        return () => {
            document.removeEventListener('visibilitychange', onVis)
            lock?.release().catch(() => {})
        }
    }, [])

    // Auth check
    useEffect(() => {
        try {
            const raw = localStorage.getItem('barbero_session')
            if (!raw) {
                router.replace('/tablet/login?from=/tablet/tablero')
                return
            }
            setBarbero(JSON.parse(raw))
        } catch {
            router.replace('/tablet/login?from=/tablet/tablero')
        }
    }, [router])

    const cargarDatos = useCallback(async () => {
        if (!barbero?.id) return
        try {
            const [{ data: citasData }, { data: serviciosData }] = await Promise.all([
                supabase
                    .from('vista_citas_app')
                    .select('*')
                    .eq('barbero_id', barbero.id)
                    .eq('fecha_cita_local', hoyStr)
                    .order('timestamp_inicio_local', { ascending: true }),
                supabase
                    .from('servicios')
                    .select('id, nombre, precio, duracion_minutos, activo')
                    .eq('activo', true)
                    .order('precio', { ascending: true }),
            ])
            if (citasData) setCitas(citasData as CitaDesdeVista[])
            if (serviciosData) setServicios(serviciosData as Servicio[])
        } catch (err) {
            console.error('Error cargando tablero:', err)
        } finally {
            setLoading(false)
        }
    }, [barbero?.id, hoyStr, supabase])

    useEffect(() => {
        if (!barbero?.id) return
        cargarDatos()

        const channel = supabase
            .channel(`tablero_kiosk_${barbero.id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'citas', filter: `barbero_id=eq.${barbero.id}` },
                () => {
                    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
                    reloadTimerRef.current = setTimeout(() => cargarDatos(), 500)
                }
            )
            .subscribe()

        const poll = setInterval(() => cargarDatos(), 60000)

        return () => {
            if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
            clearInterval(poll)
            supabase.removeChannel(channel)
        }
    }, [barbero?.id, cargarDatos, supabase])

    // KPIs de montos de dinero y volumen
    const kpis = useMemo(() => {
        const finalizadas = citas.filter((c) => c.estado === 'finalizada')
        const porCobrarList = citas.filter((c) => c.estado === 'por_cobrar')
        const activas = citas.filter((c) => !['cancelada', 'no_show'].includes(c.estado))

        const ingresosHoy = finalizadas.reduce(
            (sum, c) => sum + Number(c.monto_pagado ?? c.servicio_precio ?? 0),
            0
        )
        const porCobrarMonto = porCobrarList.reduce(
            (sum, c) => sum + Number(c.servicio_precio ?? 0),
            0
        )
        const pct = Number(barbero?.comision_porcentaje ?? 50) / 100
        const comisionHoy = Math.round(ingresosHoy * pct)

        return {
            ingresosHoy,
            comisionHoy,
            porCobrarMonto,
            porCobrarCount: porCobrarList.length,
            completadas: finalizadas.length,
            totalActivas: activas.length,
            pctLabel: Math.round(pct * 100),
        }
    }, [barbero?.comision_porcentaje, citas])

    const sillaActiva = useMemo(
        () => citas.find((c) => c.estado === 'en_proceso' || c.estado === 'por_cobrar') || null,
        [citas]
    )

    const citasPendientes = useMemo(
        () =>
            citas.filter(
                (c) =>
                    c.id !== sillaActiva?.id &&
                    ['confirmada', 'en_espera'].includes(c.estado)
            ),
        [citas, sillaActiva?.id]
    )

    const voiceContext = useMemo<VoiceActionContext>(
        () => ({
            barbero: barbero || ({ id: '', nombre: 'Barbero' } as Barbero),
            citas,
            servicios,
            fechaActual: hoyStr,
            onRefresh: cargarDatos,
            onOpenCheckout: (c) => setCheckoutCita(c),
            onOpenNewCita: () => setIsNewCitaOpen(true),
            onSwitchSection: () => {},
        }),
        [barbero, cargarDatos, citas, hoyStr, servicios]
    )

    // Process voice command: AI Agent webhook first, then local fallback
    const handleVoiceTranscript = useCallback(
        async (text: string) => {
            const clean = text.trim()
            if (!clean) return
            setAiProcessing(true)

            const timeStr = now.toLocaleTimeString('es-MX', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
            })

            const pushFeed = (reply: string, source: VoiceFeedItem['source']) => {
                setVoiceFeed((prev) =>
                    [{ id: `${Date.now()}`, time: timeStr, transcript: clean, reply, source }, ...prev].slice(0, 5)
                )
            }

            try {
                const selectedMic = audioDevices.find((d) => d.deviceId === selectedDeviceId)
                const res = await fetch('/api/voice-agent', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        transcript: clean,
                        barbero: barbero ? { id: barbero.id, nombre: barbero.nombre, sucursal_id: barbero.sucursal_id } : null,
                        fecha: hoyStr,
                        deviceLabel: selectedMic?.label || 'Predeterminado',
                        citasResumen: citas.slice(0, 8).map((c) => ({
                            id: c.id,
                            cliente: c.cliente_nombre,
                            servicio: c.servicio_nombre,
                            estado: c.estado,
                            hora: c.hora_cita_local,
                        })),
                    }),
                })
                const agentData = await res.json()

                if (agentData?.handled) {
                    const reply = agentData.reply || 'Acción ejecutada por el agente IA.'
                    pushFeed(reply, 'ai_agent')
                    toast.success(reply)
                    if (ttsEnabled) speak(reply)
                    if (agentData.refreshAgenda) cargarDatos()
                    return
                }
            } catch {
                // Fallback to local voice engine below
            } finally {
                setAiProcessing(false)
            }

            // Local instant voice engine fallback
            const customActions = loadCustomVoiceActions()
            const intent = resolveVoiceCommand(clean, voiceContext, customActions)
            if (intent) {
                try {
                    const result = await intent.execute(voiceContext)
                    pushFeed(result.message, result.ok ? 'local' : 'error')
                    if (result.ok) {
                        toast.success(result.message)
                        if (ttsEnabled && result.spokenText) speak(result.spokenText)
                    } else {
                        toast.error(result.message)
                    }
                } catch {
                    pushFeed('Error al ejecutar comando local.', 'error')
                }
            } else {
                const msg = 'No se reconoció la intención. Puedes crear una acción personalizada.'
                pushFeed(msg, 'error')
                toast.info(msg)
            }
        },
        [audioDevices, barbero, cargarDatos, citas, hoyStr, now, selectedDeviceId, speak, ttsEnabled, voiceContext]
    )

    // Quick-create Walk-in widget handler
    const handleQuickWalkIn = async (servicio: Servicio) => {
        if (!barbero?.id) return
        setCreatingQuickId(String(servicio.id))
        try {
            const current = new Date()
            const minsNow = getHermosilloMins(current)
            const roundedMins = Math.ceil(minsNow / 15) * 15
            const diffMs = (roundedMins - minsNow) * 60000
            const startDate = new Date(current.getTime() + diffMs)
            const endDate = new Date(startDate.getTime() + (servicio.duracion_minutos || 30) * 60000)

            const res = await fetch('/api/citas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sucursal_id: barbero.sucursal_id || undefined,
                    barbero_id: barbero.id,
                    servicio_id: servicio.id,
                    cliente_nombre: 'Cliente Walk-in',
                    cliente_telefono: '0000000000',
                    timestamp_inicio: formatToHermosilloISO(startDate),
                    timestamp_fin: formatToHermosilloISO(endDate),
                    estado: 'en_espera',
                    origen: 'walkin',
                }),
            })

            if (!res.ok) {
                const errBody = await res.json().catch(() => ({}))
                toast.error(errBody?.message || 'No se pudo crear el walk-in rápido')
            } else {
                const hh = String(Math.floor((roundedMins % 1440) / 60)).padStart(2, '0')
                const mm = String(roundedMins % 60).padStart(2, '0')
                toast.success(`Walk-in ${servicio.nombre} creado (${formato12h(`${hh}:${mm}`)})`)
                cargarDatos()
            }
        } catch {
            toast.error('Error al crear acceso rápido')
        } finally {
            setCreatingQuickId(null)
        }
    }

    const handleAdvanceEstado = async (cita: CitaDesdeVista) => {
        const nextMap: Partial<Record<EstadoCita, EstadoCita>> = {
            confirmada: 'en_espera',
            en_espera: 'en_proceso',
            en_proceso: 'por_cobrar',
        }
        if (cita.estado === 'por_cobrar') {
            setCheckoutCita(cita)
            return
        }
        const next = nextMap[cita.estado]
        if (!next) return

        try {
            await cambiarEstadoCita(cita, next)
            toast.success(`Cita actualizada a ${ESTADO_LABELS[next].label}`)
            cargarDatos()
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar la cita')
        }
    }

    const toggleContinuousVoice = () => {
        if (isListening || continuousMode) {
            stopListening()
        } else {
            startListening(handleVoiceTranscript, undefined, true)
        }
    }

    const bluetoothDevices = audioDevices.filter((d) => d.isBluetooth)
    const selectedMic = audioDevices.find((d) => d.deviceId === selectedDeviceId)

    const clockText = now.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    })
    const dateText = now.toLocaleDateString('es-MX', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    })

    return (
        <div className="min-h-screen bg-[#07080C] text-foreground flex flex-col p-3 sm:p-4 gap-3 sm:gap-4 select-none">
            {/* Top Kiosk Status Bar */}
            <header className="rounded-2xl border border-border bg-card/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                        <Scissors className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h1 className="text-sm sm:text-base font-black uppercase tracking-tight truncate">
                                {barbero?.nombre || 'Tablero Barbero'}
                            </h1>
                            <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    wakeLockActive
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                        : 'bg-muted text-muted-foreground border-border'
                                }`}
                            >
                                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                                KIOSCO
                            </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground capitalize">
                            {dateText} · Cholo Barbershop
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3">
                    <div className="text-right hidden sm:block">
                        <p className="text-lg font-black tabular-nums leading-none text-primary">
                            {clockText}
                        </p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">
                            Hermosillo
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => setTtsEnabled((v) => !v)}
                        title={ttsEnabled ? 'Silenciar voz IA' : 'Activar voz IA'}
                        className="w-10 h-10 rounded-xl border border-border bg-muted/50 flex items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                        {ttsEnabled ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4" />}
                    </button>

                    <button
                        type="button"
                        onClick={cargarDatos}
                        title="Refrescar datos"
                        className="w-10 h-10 rounded-xl border border-border bg-muted/50 flex items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>

                    <Link
                        href="/tablet"
                        className="h-10 px-3 rounded-xl border border-border bg-muted/60 hover:border-primary/40 flex items-center gap-1.5 text-xs font-bold"
                    >
                        <LayoutGrid className="w-4 h-4 text-primary" />
                        <span className="hidden sm:inline">Cronograma</span>
                    </Link>
                </div>
            </header>

            {/* Row 1: Money & Volume KPIs */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-3.5">
                    <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[10px] font-black uppercase tracking-widest">Ingresos Hoy</span>
                        <DollarSign className="w-4 h-4 text-primary" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-foreground">
                        ${kpis.ingresosHoy.toLocaleString('es-MX')}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                        {kpis.completadas} {kpis.completadas === 1 ? 'servicio cobrado' : 'servicios cobrados'}
                    </p>
                </div>

                <div className="rounded-2xl border border-emerald-500/25 bg-card/80 p-3.5">
                    <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[10px] font-black uppercase tracking-widest">Tu Comisión ({kpis.pctLabel}%)</span>
                        <Wallet className="w-4 h-4 text-emerald-400" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-emerald-400">
                        ${kpis.comisionHoy.toLocaleString('es-MX')}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Ganancia neta del día</p>
                </div>

                <div className="rounded-2xl border border-blue-500/25 bg-card/80 p-3.5">
                    <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[10px] font-black uppercase tracking-widest">Por Cobrar</span>
                        <TrendingUp className="w-4 h-4 text-blue-400" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-blue-400">
                        ${kpis.porCobrarMonto.toLocaleString('es-MX')}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                        {kpis.porCobrarCount} {kpis.porCobrarCount === 1 ? 'ticket pendiente' : 'tickets pendientes'}
                    </p>
                </div>

                <div className="rounded-2xl border border-border bg-card/80 p-3.5">
                    <div className="flex items-center justify-between text-muted-foreground">
                        <span className="text-[10px] font-black uppercase tracking-widest">Agenda Hoy</span>
                        <Calendar className="w-4 h-4 text-primary" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-foreground">
                        {kpis.completadas} <span className="text-base font-bold text-muted-foreground">/ {kpis.totalActivas}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                        {citasPendientes.length} por atender
                    </p>
                </div>
            </section>

            {/* Row 2: Main Workspace (Agenda Left + Quick Actions & Bluetooth Voice Right) */}
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 min-h-0">
                {/* Left: Live Agenda Section */}
                <section className="lg:col-span-7 rounded-2xl border border-border bg-card/70 p-4 flex flex-col gap-3 min-h-[320px]">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-primary" />
                            <h2 className="text-xs font-black uppercase tracking-widest">Agenda del Día</h2>
                        </div>
                        <span className="text-[11px] font-bold text-muted-foreground">
                            {citasPendientes.length + (sillaActiva ? 1 : 0)} activas
                        </span>
                    </div>

                    {/* Silla Activa Highlight */}
                    {sillaActiva && (
                        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                                    {sillaActiva.estado === 'por_cobrar' ? 'Listo para Cobro' : 'En Silla Ahora'}
                                </span>
                                <p className="text-base font-black text-foreground truncate">
                                    {sillaActiva.cliente_nombre || 'Cliente'}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {sillaActiva.servicio_nombre} · ${Number(sillaActiva.servicio_precio || 0).toLocaleString('es-MX')} ·{' '}
                                    {formato12h((sillaActiva.hora_cita_local || '').slice(0, 5))}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleAdvanceEstado(sillaActiva)}
                                className="h-11 px-4 rounded-xl bg-gradient-gold text-black text-xs font-black uppercase tracking-wider active:scale-95 shrink-0"
                            >
                                {sillaActiva.estado === 'por_cobrar' ? 'Cobrar Ahora $' : 'Terminar Corte'}
                            </button>
                        </div>
                    )}

                    {/* Upcoming Appointments List */}
                    <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                        {citasPendientes.length === 0 && !sillaActiva ? (
                            <div className="h-full min-h-[180px] rounded-xl border border-dashed border-border flex flex-col items-center justify-center text-center p-4">
                                <UserCheck className="w-8 h-8 text-muted-foreground/50 mb-2" />
                                <p className="text-xs font-bold text-foreground">Sin citas pendientes por ahora</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                    Usa los accesos directos o dicta una cita por voz.
                                </p>
                            </div>
                        ) : (
                            citasPendientes.map((cita) => {
                                const badge = ESTADO_LABELS[cita.estado] || ESTADO_LABELS.confirmada
                                const horaText = (cita.hora_cita_local || '').slice(0, 5)
                                return (
                                    <div
                                        key={cita.id}
                                        className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5 flex items-center justify-between gap-2"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="px-2.5 py-1.5 rounded-lg bg-muted text-center shrink-0">
                                                <p className="text-xs font-black tabular-nums text-primary">
                                                    {formato12h(horaText)}
                                                </p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-sm font-bold text-foreground truncate">
                                                    {cita.cliente_nombre || 'Cliente'}
                                                </p>
                                                <p className="text-[11px] text-muted-foreground truncate">
                                                    {cita.servicio_nombre} · ${Number(cita.servicio_precio || 0).toLocaleString('es-MX')}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${badge.cls}`}>
                                                {badge.label}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleAdvanceEstado(cita)}
                                                className="h-9 px-3 rounded-lg bg-primary/15 border border-primary/30 text-[11px] font-bold text-primary hover:bg-primary/25 active:scale-95"
                                            >
                                                {cita.estado === 'confirmada' ? 'Llegó' : 'Pasar a Silla'}
                                            </button>
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                </section>

                {/* Right: Quick Booking Widgets + Bluetooth Voice AI Channel */}
                <aside className="lg:col-span-5 flex flex-col gap-3">
                    {/* Quick Booking Widgets */}
                    <div className="rounded-2xl border border-border bg-card/70 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Zap className="w-4 h-4 text-primary" />
                                <h2 className="text-xs font-black uppercase tracking-widest">Accesos Directos</h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsNewCitaOpen(true)}
                                className="h-8 px-3 rounded-lg bg-gradient-gold text-black text-[11px] font-black uppercase tracking-wider flex items-center gap-1 active:scale-95"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nueva Cita</span>
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            {servicios.slice(0, 4).map((srv) => {
                                const isBusy = creatingQuickId === String(srv.id)
                                return (
                                    <button
                                        key={srv.id}
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleQuickWalkIn(srv)}
                                        className="rounded-xl border border-border bg-background/70 hover:border-primary/50 p-3 text-left transition-all active:scale-95 disabled:opacity-60"
                                    >
                                        <p className="text-xs font-black text-foreground truncate">
                                            {srv.nombre}
                                        </p>
                                        <div className="flex items-center justify-between mt-1">
                                            <span className="text-xs font-bold text-primary">
                                                ${Number(srv.precio).toLocaleString('es-MX')}
                                            </span>
                                            <span className="text-[10px] text-muted-foreground">
                                                {isBusy ? 'Creando...' : 'Walk-in 1-tap'}
                                            </span>
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Bluetooth Mic + Background AI Agent Voice Channel */}
                    <div className="flex-1 rounded-2xl border border-primary/30 bg-card/80 p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Radio className={`w-4 h-4 ${isListening ? 'text-red-400 animate-pulse' : 'text-primary'}`} />
                                <h2 className="text-xs font-black uppercase tracking-widest">
                                    Canal de Voz & Agente IA
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsVoiceModalOpen(true)}
                                className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Acciones / Texto</span>
                            </button>
                        </div>

                        {/* Bluetooth / Audio Input Selector */}
                        <div className="rounded-xl border border-border bg-background/60 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
                                    <Bluetooth className={`w-3.5 h-3.5 ${bluetoothDevices.length > 0 ? 'text-sky-400' : 'text-muted-foreground'}`} />
                                    <span>
                                        {bluetoothDevices.length > 0
                                            ? `${bluetoothDevices.length} Micrófono Bluetooth detectado`
                                            : 'Entrada de Micrófono (Bluetooth / Tablet)'}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await requestPermission()
                                        await refreshAudioDevices()
                                    }}
                                    className="text-[10px] font-bold text-primary hover:underline"
                                >
                                    Detectar BT
                                </button>
                            </div>

                            <select
                                value={selectedDeviceId}
                                onChange={(e) => setSelectedDeviceId(e.target.value)}
                                aria-label="Seleccionar micrófono"
                                className="w-full h-9 px-2.5 rounded-lg bg-muted/60 border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                            >
                                <option value="">Micrófono predeterminado del sistema</option>
                                {audioDevices.map((dev) => (
                                    <option key={dev.deviceId} value={dev.deviceId}>
                                        {dev.isBluetooth ? `[Bluetooth] ${dev.label}` : dev.label}
                                    </option>
                                ))}
                            </select>
                            {selectedMic?.isBluetooth && (
                                <p className="text-[10px] font-semibold text-sky-400 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Conectado a audio Bluetooth: {selectedMic.label}
                                </p>
                            )}
                        </div>

                        {/* Continuous Background Listening / Push-to-Talk Controls */}
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={!isSecure || !isSupported}
                                onClick={toggleContinuousVoice}
                                className={`flex-1 h-12 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 ${
                                    isListening || continuousMode
                                        ? 'bg-red-500 text-white shadow-[0_0_20px_rgba(239,68,68,0.4)]'
                                        : 'bg-gradient-gold text-black'
                                }`}
                            >
                                {isListening || continuousMode ? (
                                    <>
                                        <MicOff className="w-4 h-4" />
                                        <span>Detener Escucha IA</span>
                                    </>
                                ) : (
                                    <>
                                        <Mic className="w-4 h-4" />
                                        <span>Activar Canal de Voz</span>
                                    </>
                                )}
                            </button>

                            <button
                                type="button"
                                disabled={!isSecure || !isSupported || isListening}
                                onClick={() => startListening(handleVoiceTranscript, undefined, false)}
                                className="h-12 px-3.5 rounded-xl border border-border bg-muted/60 text-xs font-bold hover:border-primary/40 active:scale-95 disabled:opacity-50"
                                title="Dictar un comando puntual"
                            >
                                1 Toque
                            </button>
                        </div>

                        {/* Live Status / Transcript */}
                        {(interimTranscript || transcript || aiProcessing || voiceError || permissionState === 'denied') && (
                            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs space-y-1">
                                {aiProcessing && (
                                    <p className="text-primary font-bold animate-pulse">
                                        Enviando petición al agente IA…
                                    </p>
                                )}
                                {(interimTranscript || transcript) && (
                                    <p className="text-foreground font-medium">
                                        “{interimTranscript || transcript}”
                                    </p>
                                )}
                                {voiceError && (
                                    <p className="text-destructive text-[11px] font-medium">{voiceError}</p>
                                )}
                            </div>
                        )}

                        {/* Voice & AI Agent Feed */}
                        <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[90px]">
                            {voiceFeed.length === 0 ? (
                                <p className="text-[11px] text-muted-foreground text-center py-4">
                                    Canal listo. Activa el micrófono Bluetooth o de la tablet para enviar órdenes al agente IA.
                                </p>
                            ) : (
                                voiceFeed.map((item) => (
                                    <div
                                        key={item.id}
                                        className="rounded-lg border border-border bg-background/50 px-2.5 py-2 text-[11px] space-y-0.5"
                                    >
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span className="font-bold text-foreground truncate">
                                                “{item.transcript}”
                                            </span>
                                            <span className="text-[10px] shrink-0 ml-2">{item.time}</span>
                                        </div>
                                        <p className={item.source === 'error' ? 'text-destructive' : 'text-emerald-400'}>
                                            {item.source === 'ai_agent' ? 'IA: ' : ''}{item.reply}
                                        </p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </aside>
            </div>

            {/* Modals */}
            {barbero && (
                <TabletNuevaCitaModal
                    isOpen={isNewCitaOpen}
                    onClose={() => setIsNewCitaOpen(false)}
                    barberoId={barbero.id}
                    sucursalId={barbero.sucursal_id || undefined}
                    citasDelDia={citas}
                    onCitaCreada={cargarDatos}
                    serviciosProp={servicios}
                />
            )}

            {checkoutCita && (
                <CheckOutModal
                    cita={checkoutCita}
                    isOpen={!!checkoutCita}
                    onClose={() => setCheckoutCita(null)}
                    onUpdate={() => {
                        setCheckoutCita(null)
                        cargarDatos()
                    }}
                />
            )}

            <VoiceChannelModal
                isOpen={isVoiceModalOpen}
                onClose={() => setIsVoiceModalOpen(false)}
                context={voiceContext}
            />
        </div>
    )
}
