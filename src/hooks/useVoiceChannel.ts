'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

interface SpeechRecognitionAlternativeLike {
    transcript: string
    confidence: number
}

interface SpeechRecognitionResultLike {
    isFinal: boolean
    length: number
    [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike extends Event {
    resultIndex: number
    results: {
        length: number
        [index: number]: SpeechRecognitionResultLike
    }
}

interface SpeechRecognitionErrorEventLike extends Event {
    error: string
}

interface SpeechRecognitionInstance extends EventTarget {
    lang: string
    continuous: boolean
    interimResults: boolean
    maxAlternatives: number
    onstart: (() => void) | null
    onend: (() => void) | null
    onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
    onresult: ((event: SpeechRecognitionEventLike) => void) | null
    start: () => void
    stop: () => void
    abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
    if (typeof window === 'undefined') return null
    const w = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor
        webkitSpeechRecognition?: SpeechRecognitionCtor
    }
    return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

const ERROR_MESSAGES: Record<string, string> = {
    'not-allowed': 'Permiso de micrófono denegado. Habilítalo en tu navegador.',
    'service-not-allowed': 'El servicio de voz del navegador no está disponible.',
    'no-speech': 'No se detectó voz. Intenta hablar más cerca del micrófono.',
    'audio-capture': 'No se encontró ningún micrófono disponible.',
    'network': 'Sin conexión al servicio de voz. Escribe tu comando abajo.',
    'aborted': '',
    'language-not-supported': 'Idioma no soportado. Intentando en español estándar…',
}

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unknown'

export interface AudioInputOption {
    deviceId: string
    label: string
    isBluetooth: boolean
}

const SELECTED_MIC_STORAGE_KEY = 'cholo_voice_mic_device_v1'
const BT_LABEL_REGEX = /bluetooth|bt\b|headset|hands-free|handsfree|airpods|buds|wireless|earphone|audifono|manos libres|a2dp|hfp|sco/i

export function useVoiceChannel(lang = 'es-MX') {
    const [isSupported, setIsSupported] = useState(false)
    const [isSecure, setIsSecure] = useState(true)
    const [permissionState, setPermissionState] = useState<MicPermissionState>('unknown')
    const [isListening, setIsListening] = useState(false)
    const [continuousMode, setContinuousMode] = useState(false)
    const [transcript, setTranscript] = useState('')
    const [interimTranscript, setInterimTranscript] = useState('')
    const [error, setError] = useState('')
    const [isSpeaking, setIsSpeaking] = useState(false)
    const [isNetworkError, setIsNetworkError] = useState(false)
    const [audioDevices, setAudioDevices] = useState<AudioInputOption[]>([])
    const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>('')

    const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
    const retryCountRef = useRef(0)
    const continuousRef = useRef(false)
    const callbackRef = useRef<((text: string) => void) | undefined>(undefined)

    // Lang fallback chain: es-MX → es → en-US
    const LANG_FALLBACKS = [lang, 'es', 'en-US']

    const setSelectedDeviceId = useCallback((deviceId: string) => {
        setSelectedDeviceIdState(deviceId)
        if (typeof window !== 'undefined') {
            if (deviceId) {
                localStorage.setItem(SELECTED_MIC_STORAGE_KEY, deviceId)
            } else {
                localStorage.removeItem(SELECTED_MIC_STORAGE_KEY)
            }
        }
    }, [])

    const refreshAudioDevices = useCallback(async () => {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
        try {
            const devices = await navigator.mediaDevices.enumerateDevices()
            const inputs: AudioInputOption[] = devices
                .filter((d) => d.kind === 'audioinput')
                .map((d, idx) => {
                    const rawLabel = d.label || `Micrófono ${idx + 1}`
                    return {
                        deviceId: d.deviceId,
                        label: rawLabel,
                        isBluetooth: BT_LABEL_REGEX.test(rawLabel),
                    }
                })
            setAudioDevices(inputs)
        } catch {
            // Ignore enumerateDevices errors
        }
    }, [])

    useEffect(() => {
        setIsSupported(!!getSpeechRecognitionCtor())
        if (typeof window !== 'undefined') {
            setIsSecure(window.isSecureContext)
            const saved = localStorage.getItem(SELECTED_MIC_STORAGE_KEY)
            if (saved) setSelectedDeviceIdState(saved)
        }

        refreshAudioDevices()

        const handleDeviceChange = () => {
            refreshAudioDevices()
        }
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
            navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange)
        }

        let permStatus: PermissionStatus | null = null
        let handleChange: (() => void) | null = null

        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
            navigator.permissions
                .query({ name: 'microphone' as PermissionName })
                .then((status) => {
                    permStatus = status
                    setPermissionState(status.state as MicPermissionState)
                    handleChange = () => {
                        setPermissionState(status.state as MicPermissionState)
                        if (status.state === 'granted') {
                            setError('')
                            refreshAudioDevices()
                        }
                    }
                    status.addEventListener('change', handleChange)
                })
                .catch(() => {
                    // Safari / algunos navegadores no soportan permissions.query('microphone')
                    setPermissionState('unknown')
                })
        }

        return () => {
            continuousRef.current = false
            if (typeof navigator !== 'undefined' && navigator.mediaDevices?.removeEventListener) {
                navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange)
            }
            if (permStatus && handleChange) {
                permStatus.removeEventListener('change', handleChange)
            }
            try {
                recognitionRef.current?.abort()
            } catch {
                // Ignore cleanup errors
            }
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel()
            }
        }
    }, [refreshAudioDevices])

    const requestPermission = useCallback(async (deviceIdOverride?: string): Promise<boolean> => {
        if (typeof window !== 'undefined' && !window.isSecureContext) {
            setIsSecure(false)
            setError('El navegador bloquea el micrófono en conexiones HTTP que no sean localhost. Abre la app en http://localhost:3000 o usa HTTPS.')
            return false
        }

        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            setError('Tu navegador no permite solicitar acceso al micrófono desde esta vista.')
            return false
        }

        const targetId = deviceIdOverride ?? selectedDeviceId
        const constraints: MediaStreamConstraints = targetId
            ? { audio: { deviceId: { ideal: targetId } } }
            : { audio: true }

        try {
            const stream = await navigator.mediaDevices.getUserMedia(constraints)
            stream.getTracks().forEach((track) => track.stop())
            setPermissionState('granted')
            setError('')
            await refreshAudioDevices()
            return true
        } catch (err: unknown) {
            const name = err instanceof DOMException ? err.name : ''
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
                setPermissionState('denied')
                setError('Permiso de micrófono bloqueado. Habilítalo en el ícono de candado/ajustes junto a la URL y recarga.')
            } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
                setError('No se detectó ningún micrófono conectado en este dispositivo.')
            } else {
                setError('No se pudo acceder al micrófono. Revisa los permisos del navegador.')
            }
            return false
        }
    }, [refreshAudioDevices, selectedDeviceId])

    const stopListening = useCallback(() => {
        continuousRef.current = false
        setContinuousMode(false)
        try {
            recognitionRef.current?.stop()
        } catch {
            // Ignore stop errors
        }
        setIsListening(false)
    }, [])

    const startListening = useCallback(async (onFinalTranscript?: (text: string) => void, langOverride?: string, keepContinuous?: boolean) => {
        if (typeof window !== 'undefined' && !window.isSecureContext) {
            setIsSecure(false)
            setError('El navegador bloquea el micrófono en HTTP sin localhost. Usa http://localhost:3000 o HTTPS.')
            return
        }

        const Ctor = getSpeechRecognitionCtor()
        if (!Ctor) {
            setError('Tu navegador no soporta dictado por voz. Puedes escribir el comando abajo.')
            return
        }

        if (onFinalTranscript) {
            callbackRef.current = onFinalTranscript
        }

        if (typeof keepContinuous === 'boolean') {
            continuousRef.current = keepContinuous
            setContinuousMode(keepContinuous)
        }

        if (!langOverride) {
            retryCountRef.current = 0
            if ((permissionState !== 'granted' || selectedDeviceId) && typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') {
                const granted = await requestPermission()
                if (!granted) {
                    continuousRef.current = false
                    setContinuousMode(false)
                    return
                }
            }
        }

        // Stop any active TTS before listening
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel()
            setIsSpeaking(false)
        }

        try {
            recognitionRef.current?.abort()
        } catch {
            // Ignore
        }

        setError('')
        setIsNetworkError(false)
        setTranscript('')
        setInterimTranscript('')

        const activeLang = langOverride ?? (retryCountRef.current < LANG_FALLBACKS.length ? LANG_FALLBACKS[retryCountRef.current] : LANG_FALLBACKS[0])

        const recognition = new Ctor()
        recognition.lang = activeLang
        recognition.continuous = false
        recognition.interimResults = true
        recognition.maxAlternatives = 1

        let finalBuffer = ''

        recognition.onstart = () => {
            setIsListening(true)
        }

        recognition.onresult = (event) => {
            let interim = ''
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const res = event.results[i]
                const piece = res[0]?.transcript || ''
                if (res.isFinal) {
                    finalBuffer += (finalBuffer ? ' ' : '') + piece.trim()
                } else {
                    interim += piece
                }
            }
            if (finalBuffer) setTranscript(finalBuffer)
            setInterimTranscript(interim.trim())
        }

        recognition.onerror = (event) => {
            if (event.error === 'network' || event.error === 'language-not-supported') {
                // Try next lang in fallback chain
                const nextRetry = retryCountRef.current + 1
                if (nextRetry < LANG_FALLBACKS.length) {
                    retryCountRef.current = nextRetry
                    setError(`Reintentando con idioma alternativo (${LANG_FALLBACKS[nextRetry]})…`)
                    setTimeout(() => startListening(callbackRef.current, LANG_FALLBACKS[nextRetry]), 600)
                    return
                }
                // All fallbacks exhausted → show network error and switch to text mode
                continuousRef.current = false
                setContinuousMode(false)
                setIsNetworkError(true)
                setError('Sin conexión al servicio de voz. Escribe tu comando abajo.')
            } else {
                if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                    setPermissionState('denied')
                    continuousRef.current = false
                    setContinuousMode(false)
                }
                const msg = ERROR_MESSAGES[event.error] ?? `Error de voz: ${event.error}`
                if (msg && !(continuousRef.current && event.error === 'no-speech')) {
                    setError(msg)
                }
            }
            setIsListening(false)
        }

        recognition.onend = () => {
            setIsListening(false)
            setInterimTranscript('')
            const clean = finalBuffer.trim()
            if (clean && callbackRef.current) {
                retryCountRef.current = 0 // reset on success
                callbackRef.current(clean)
            }
            if (continuousRef.current) {
                setTimeout(() => {
                    if (continuousRef.current) {
                        startListening(callbackRef.current, undefined, true)
                    }
                }, 450)
            }
        }

        recognitionRef.current = recognition
        try {
            recognition.start()
        } catch {
            setError('No se pudo iniciar el micrófono.')
            setIsListening(false)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lang, permissionState, requestPermission, selectedDeviceId])

    const speak = useCallback((text: string) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return
        try {
            window.speechSynthesis.cancel()
            const utterance = new SpeechSynthesisUtterance(text)
            utterance.lang = lang
            utterance.rate = 1.05
            utterance.onstart = () => setIsSpeaking(true)
            utterance.onend = () => setIsSpeaking(false)
            utterance.onerror = () => setIsSpeaking(false)
            window.speechSynthesis.speak(utterance)
        } catch {
            setIsSpeaking(false)
        }
    }, [lang])

    const resetTranscript = useCallback(() => {
        setTranscript('')
        setInterimTranscript('')
        setError('')
    }, [])

    return {
        isSupported,
        isSecure,
        permissionState,
        isListening,
        continuousMode,
        transcript,
        interimTranscript,
        error,
        isSpeaking,
        isNetworkError,
        audioDevices,
        selectedDeviceId,
        setSelectedDeviceId,
        refreshAudioDevices,
        requestPermission,
        startListening,
        stopListening,
        resetTranscript,
        speak,
    }
}
