'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVoiceChannel } from '@/hooks/useVoiceChannel'
import {
    getRegisteredVoiceActions,
    loadCustomVoiceActions,
    resolveVoiceCommand,
    saveCustomVoiceActions,
    type CustomVoiceAction,
    type CustomVoiceTemplate,
    type ParsedVoiceIntent,
    type VoiceActionContext,
    type VoiceActionResult,
} from '@/lib/voice-actions'
import type { EstadoCita } from '@/lib/types'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import {
    Mic,
    Square,
    Send,
    Volume2,
    VolumeX,
    Plus,
    Trash2,
    CheckCircle2,
    AlertCircle,
    Sparkles,
    X,
} from 'lucide-react'
import { toast } from 'sonner'

interface VoiceChannelModalProps {
    isOpen: boolean
    onClose: () => void
    context: VoiceActionContext
}

const QUICK_EXAMPLES = [
    '¿Qué sigue?',
    '¿Cuánto llevo hoy?',
    'Terminar corte',
    'Cobrar 250 en efectivo',
    'Agendar a Carlos corte a las 5',
]

export function VoiceChannelModal({ isOpen, onClose, context }: VoiceChannelModalProps) {
    const {
        isSupported,
        isSecure,
        permissionState,
        isListening,
        transcript,
        interimTranscript,
        error,
        isNetworkError,
        requestPermission,
        startListening,
        stopListening,
        resetTranscript,
        speak,
    } = useVoiceChannel('es-MX')

    const [activeTab, setActiveTab] = useState<'canal' | 'acciones'>('canal')
    const [manualText, setManualText] = useState('')
    const [ttsEnabled, setTtsEnabled] = useState(true)
    const [pendingIntent, setPendingIntent] = useState<ParsedVoiceIntent | null>(null)
    const [result, setResult] = useState<VoiceActionResult | null>(null)
    const [executing, setExecuting] = useState(false)

    const textInputRef = useRef<HTMLInputElement>(null)

    // Auto-focus text input when network error occurs
    useEffect(() => {
        if (isNetworkError && textInputRef.current) {
            setTimeout(() => textInputRef.current?.focus(), 100)
        }
    }, [isNetworkError])

    // Custom voice actions state
    const [customActions, setCustomActions] = useState<CustomVoiceAction[]>([])
    const [newPhrase, setNewPhrase] = useState('')
    const [newLabel, setNewLabel] = useState('')
    const [newTemplate, setNewTemplate] = useState<CustomVoiceTemplate>('crear_cita')
    const [newServicioId, setNewServicioId] = useState('')
    const [newEstado, setNewEstado] = useState<EstadoCita>('en_proceso')
    const [newVista, setNewVista] = useState<'agenda' | 'caja' | 'nueva_cita'>('caja')

    useEffect(() => {
        if (isOpen) {
            const loaded = loadCustomVoiceActions()
            setCustomActions(loaded)
            if (context.servicios.length > 0 && !newServicioId) {
                setNewServicioId(String(context.servicios[0].id))
            }
        } else {
            stopListening()
            resetTranscript()
            setPendingIntent(null)
            setResult(null)
            setManualText('')
        }
    }, [isOpen, context.servicios, newServicioId, resetTranscript, stopListening])

    const runExecute = useCallback(
        async (intent: ParsedVoiceIntent) => {
            setExecuting(true)
            try {
                const res = await intent.execute(context)
                setResult(res)
                setPendingIntent(null)
                if (res.ok) {
                    toast.success(res.message)
                    if (ttsEnabled && res.spokenText) {
                        speak(res.spokenText)
                    }
                } else {
                    toast.error(res.message)
                }
            } catch (err: any) {
                const msg = err?.message || 'Error al ejecutar la acción'
                setResult({ ok: false, message: msg })
                toast.error(msg)
            } finally {
                setExecuting(false)
            }
        },
        [context, speak, ttsEnabled]
    )

    const processCommand = useCallback(
        async (text: string) => {
            const clean = text.trim()
            if (!clean) return
            setManualText(clean)
            setResult(null)

            const intent = resolveVoiceCommand(clean, context, customActions)
            if (!intent) {
                setPendingIntent(null)
                setResult({
                    ok: false,
                    message: `No reconocí una acción para "${clean}". Prueba con un ejemplo o crea una acción personalizada.`,
                })
                return
            }

            if (!intent.requiresConfirmation) {
                await runExecute(intent)
            } else {
                setPendingIntent(intent)
            }
        },
        [context, customActions, runExecute]
    )

    const handleMicToggle = () => {
        if (isListening) {
            stopListening()
        } else {
            setResult(null)
            setPendingIntent(null)
            startListening((finalText) => {
                processCommand(finalText)
            })
        }
    }

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        processCommand(manualText)
    }

    const handleAddCustomAction = (e: React.FormEvent) => {
        e.preventDefault()
        if (!newPhrase.trim()) {
            toast.error('Escribe la frase que activará esta acción')
            return
        }

        const created: CustomVoiceAction = {
            id: `custom-${Date.now()}`,
            phrase: newPhrase.trim(),
            label: newLabel.trim() || newPhrase.trim(),
            template: newTemplate,
            servicioId: newTemplate === 'crear_cita' ? newServicioId : undefined,
            estadoDestino: newTemplate === 'cambiar_estado' ? newEstado : undefined,
            vistaDestino: newTemplate === 'abrir_vista' ? newVista : undefined,
        }

        const next = [created, ...customActions]
        setCustomActions(next)
        saveCustomVoiceActions(next)
        setNewPhrase('')
        setNewLabel('')
        toast.success('Acción de voz añadida')
    }

    const handleDeleteCustomAction = (id: string) => {
        const next = customActions.filter(a => a.id !== id)
        setCustomActions(next)
        saveCustomVoiceActions(next)
    }

    const builtinActions = useMemo(() => getRegisteredVoiceActions(), [])
    const liveDisplay = interimTranscript || transcript

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                showCloseButton={false}
                className="bg-background border-border text-foreground rounded-3xl w-[95vw] max-w-md max-h-[90dvh] p-0 overflow-hidden flex flex-col"
            >
                {/* Header */}
                <DialogHeader className="px-5 py-3.5 border-b border-border flex flex-row items-center justify-between shrink-0">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                            <Mic className="w-4 h-4" />
                        </div>
                        <div className="text-left">
                            <DialogTitle className="text-sm font-black uppercase tracking-tight">
                                Canal de Voz
                            </DialogTitle>
                            <DialogDescription className="text-[11px] text-muted-foreground">
                                Dicta o añade acciones rápidas
                            </DialogDescription>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setTtsEnabled(v => !v)}
                            title={ttsEnabled ? 'Silenciar respuesta por voz' : 'Activar respuesta por voz'}
                            className="w-9 h-9 rounded-xl bg-muted border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                            {ttsEnabled ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4" />}
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Cerrar"
                            className="w-9 h-9 rounded-xl bg-muted border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </DialogHeader>

                {/* Tabs */}
                <div className="px-4 pt-3 shrink-0">
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted/60 border border-border">
                        <button
                            type="button"
                            onClick={() => setActiveTab('canal')}
                            className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                                activeTab === 'canal'
                                    ? 'bg-background text-foreground shadow-sm border border-border'
                                    : 'text-muted-foreground'
                            }`}
                        >
                            Micrófono y Comandos
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('acciones')}
                            className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                                activeTab === 'acciones'
                                    ? 'bg-background text-foreground shadow-sm border border-border'
                                    : 'text-muted-foreground'
                            }`}
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Añadir Acción ({customActions.length})</span>
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {activeTab === 'canal' ? (
                        <>
                            {/* Mic Push-to-Talk Zone */}
                            <div className="rounded-2xl border border-border bg-card/60 p-5 flex flex-col items-center text-center">
                                {!isSecure && (
                                    <div className="w-full mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-left text-[11px] text-amber-200 space-y-1">
                                        <p className="font-bold text-amber-400">
                                            Permiso de micrófono bloqueado por HTTP no seguro
                                        </p>
                                        <p className="text-muted-foreground leading-relaxed">
                                            Los navegadores no permiten activar el micrófono desde una IP local en HTTP. Abre la app en{' '}
                                            <span className="text-foreground font-semibold">http://localhost:3001</span> o usa HTTPS, o escribe tu comando abajo.
                                        </p>
                                    </div>
                                )}

                                {isSecure && permissionState === 'denied' && (
                                    <div className="w-full mb-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-left text-[11px] space-y-1.5">
                                        <p className="font-bold text-destructive">
                                            Permiso de micrófono denegado en el navegador
                                        </p>
                                        <p className="text-muted-foreground leading-relaxed">
                                            Toca el ícono de ajustes/candado junto a la barra de dirección → <span className="text-foreground font-semibold">Micrófono → Permitir</span> y recarga la página.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => requestPermission()}
                                            className="px-2.5 py-1 rounded-lg bg-background border border-border text-[11px] font-bold text-foreground hover:border-primary/50"
                                        >
                                            Verificar permiso nuevamente
                                        </button>
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={handleMicToggle}
                                    disabled={!isSecure}
                                    className={`relative w-16 h-16 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                                        !isSecure
                                            ? 'bg-muted text-muted-foreground cursor-not-allowed opacity-50'
                                            : isListening
                                            ? 'bg-red-500 text-white shadow-[0_0_25px_rgba(239,68,68,0.45)]'
                                            : 'bg-gradient-gold text-black shadow-[0_0_20px_rgba(212,175,55,0.25)]'
                                    }`}
                                    aria-label={isListening ? 'Detener micrófono' : 'Hablar'}
                                >
                                    {isListening && (
                                        <span className="absolute inset-0 rounded-full border-2 border-red-400 animate-ping opacity-40" />
                                    )}
                                    {isListening ? <Square className="w-6 h-6 fill-current" /> : <Mic className="w-7 h-7" />}
                                </button>

                                <p className="text-xs font-bold mt-3 text-foreground">
                                    {!isSecure
                                        ? 'Usa localhost / HTTPS para voz o escribe abajo'
                                        : isNetworkError
                                        ? 'Sin conexión al servicio de voz — escribe tu comando abajo'
                                        : isListening
                                        ? 'Escuchando… habla claro en español'
                                        : isSupported
                                        ? permissionState === 'prompt'
                                            ? 'Toca el micrófono para otorgar permiso y dictar'
                                            : 'Toca el micrófono para dictar una acción'
                                        : 'Micrófono no disponible en este navegador — escribe abajo'}
                                </p>

                                {isSecure && permissionState === 'prompt' && !isListening && (
                                    <button
                                        type="button"
                                        onClick={() => requestPermission()}
                                        className="mt-2 px-3 py-1 rounded-lg bg-primary/15 border border-primary/30 text-[11px] font-bold text-primary hover:bg-primary/25"
                                    >
                                        Solicitar permiso de micrófono
                                    </button>
                                )}

                                {liveDisplay && (
                                    <p className="mt-2 px-3 py-1.5 rounded-xl bg-muted/80 border border-border text-xs font-medium text-primary">
                                        “{liveDisplay}”
                                    </p>
                                )}

                                {error && (
                                    <p className="mt-2 text-[11px] font-medium text-destructive flex items-center gap-1 flex-wrap justify-center">
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>{error}</span>
                                        {isNetworkError && (
                                            <button
                                                type="button"
                                                onClick={() => startListening((t) => processCommand(t))}
                                                className="underline underline-offset-2 text-primary hover:text-primary/80 font-semibold"
                                            >
                                                Reintentar
                                            </button>
                                        )}
                                    </p>
                                )}
                            </div>

                            {/* Manual Command Input (Fallback / Edit) */}
                            <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
                                <input
                                    ref={textInputRef}
                                    type="text"
                                    value={manualText}
                                    onChange={(e) => setManualText(e.target.value)}
                                    placeholder={isNetworkError || !isSecure ? 'Escribe tu comando aquí…' : 'O escribe: ej. Agendar a Luis corte a las 5'}
                                    className={`flex-1 h-11 px-3.5 rounded-xl bg-muted/50 border text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary transition-all ${
                                        isNetworkError || !isSecure ? 'border-primary/60 ring-1 ring-primary/20' : 'border-border'
                                    }`}
                                />
                                <button
                                    type="submit"
                                    aria-label="Ejecutar comando"
                                    className="w-11 h-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 active:scale-95"
                                >
                                    <Send className="w-4 h-4" />
                                </button>
                            </form>

                            {/* Pending Action Confirmation Preview */}
                            {pendingIntent && (
                                <div className="rounded-2xl border border-primary/40 bg-primary/10 p-4 space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-primary">
                                                Acción Detectada
                                            </span>
                                            <h4 className="text-sm font-black text-foreground">{pendingIntent.title}</h4>
                                            <p className="text-xs text-muted-foreground">{pendingIntent.summary}</p>
                                        </div>
                                    </div>

                                    {pendingIntent.previewDetails && (
                                        <ul className="space-y-1 text-xs text-foreground/90 bg-background/60 rounded-xl p-2.5 border border-border">
                                            {pendingIntent.previewDetails.map((d, idx) => (
                                                <li key={idx}>• {d}</li>
                                            ))}
                                        </ul>
                                    )}

                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setPendingIntent(null)}
                                            className="flex-1 h-10 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground"
                                        >
                                            Cancelar
                                        </button>
                                        <button
                                            type="button"
                                            disabled={executing}
                                            onClick={() => runExecute(pendingIntent)}
                                            className="flex-[2] h-10 rounded-xl bg-gradient-gold text-black text-xs font-black uppercase tracking-wider active:scale-95 disabled:opacity-60"
                                        >
                                            {executing ? 'Ejecutando...' : 'Confirmar Acción'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Execution Result */}
                            {result && (
                                <div
                                    className={`rounded-2xl border p-3.5 flex items-start gap-2.5 text-xs ${
                                        result.ok
                                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                                            : 'border-destructive/35 bg-destructive/10 text-destructive'
                                    }`}
                                >
                                    {result.ok ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    )}
                                    <span className="font-medium text-foreground">{result.message}</span>
                                </div>
                            )}

                            {/* Quick Example Chips */}
                            <div className="space-y-1.5">
                                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-1">
                                    Ejemplos rápidos (toca para probar)
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {QUICK_EXAMPLES.map((ex) => (
                                        <button
                                            key={ex}
                                            type="button"
                                            onClick={() => processCommand(ex)}
                                            className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                                        >
                                            {ex}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </>
                    ) : (
                        /* Tab: Crear / Administrar Acciones de Voz */
                        <div className="space-y-4">
                            <form
                                onSubmit={handleAddCustomAction}
                                className="rounded-2xl border border-border bg-card/70 p-4 space-y-3"
                            >
                                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Nueva Acción de Voz</span>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-muted-foreground block">
                                        Frase disparadora (lo que dirás)
                                    </label>
                                    <input
                                        type="text"
                                        value={newPhrase}
                                        onChange={(e) => setNewPhrase(e.target.value)}
                                        placeholder="Ej. corte express, siguiente cliente, abrir caja"
                                        className="w-full h-10 px-3 rounded-xl bg-muted/60 border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                                        required
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-muted-foreground block">
                                        Nombre de la acción (opcional)
                                    </label>
                                    <input
                                        type="text"
                                        value={newLabel}
                                        onChange={(e) => setNewLabel(e.target.value)}
                                        placeholder="Ej. Walk-in Corte Clásico"
                                        className="w-full h-10 px-3 rounded-xl bg-muted/60 border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-muted-foreground block">
                                        Qué debe hacer
                                    </label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { id: 'crear_cita' as const, label: 'Crear Cita' },
                                            { id: 'cambiar_estado' as const, label: 'Estado Cita' },
                                            { id: 'abrir_vista' as const, label: 'Abrir Vista' },
                                        ].map(({ id, label }) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => setNewTemplate(id)}
                                                className={`h-9 rounded-lg border text-[11px] font-bold ${
                                                    newTemplate === id
                                                        ? 'bg-primary/15 border-primary/40 text-primary'
                                                        : 'bg-muted/40 border-border text-muted-foreground'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {newTemplate === 'crear_cita' && context.servicios.length > 0 && (
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold text-muted-foreground block">
                                            Servicio preseleccionado
                                        </label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {context.servicios.map(s => (
                                                <button
                                                    key={s.id}
                                                    type="button"
                                                    onClick={() => setNewServicioId(String(s.id))}
                                                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                                                        String(newServicioId) === String(s.id)
                                                            ? 'bg-primary text-primary-foreground border-primary'
                                                            : 'bg-muted/40 border-border text-muted-foreground'
                                                    }`}
                                                >
                                                    {s.nombre} (${s.precio})
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {newTemplate === 'cambiar_estado' && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {(
                                            [
                                                { id: 'en_espera', label: 'En Sucursal' },
                                                { id: 'en_proceso', label: 'Iniciar Corte' },
                                                { id: 'por_cobrar', label: 'Por Cobrar' },
                                            ] as const
                                        ).map(({ id, label }) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => setNewEstado(id)}
                                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                                                    newEstado === id
                                                        ? 'bg-primary text-primary-foreground border-primary'
                                                        : 'bg-muted/40 border-border text-muted-foreground'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {newTemplate === 'abrir_vista' && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {(
                                            [
                                                { id: 'agenda', label: 'Agenda' },
                                                { id: 'caja', label: 'Caja / Finanzas' },
                                                { id: 'nueva_cita', label: 'Nueva Cita' },
                                            ] as const
                                        ).map(({ id, label }) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => setNewVista(id)}
                                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                                                    newVista === id
                                                        ? 'bg-primary text-primary-foreground border-primary'
                                                        : 'bg-muted/40 border-border text-muted-foreground'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    className="w-full h-10 rounded-xl bg-gradient-gold text-black text-xs font-black uppercase tracking-wider active:scale-95"
                                >
                                    Guardar Acción
                                </button>
                            </form>

                            {/* Custom Actions List */}
                            {customActions.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-1">
                                        Tus acciones creadas
                                    </p>
                                    {customActions.map(a => (
                                        <div
                                            key={a.id}
                                            className="rounded-xl border border-border bg-card/60 px-3 py-2.5 flex items-center justify-between gap-2"
                                        >
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-foreground truncate">{a.label}</p>
                                                <p className="text-[11px] text-primary truncate">“{a.phrase}”</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteCustomAction(a.id)}
                                                aria-label={`Eliminar ${a.label}`}
                                                className="w-8 h-8 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center shrink-0"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Built-in Actions Reference */}
                            <div className="space-y-2">
                                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-1">
                                    Acciones integradas
                                </p>
                                {builtinActions.map(def => (
                                    <div
                                        key={def.id}
                                        className="rounded-xl border border-border bg-muted/25 px-3 py-2.5 space-y-0.5"
                                    >
                                        <p className="text-xs font-bold text-foreground">{def.name}</p>
                                        <p className="text-[11px] text-muted-foreground">{def.description}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}
