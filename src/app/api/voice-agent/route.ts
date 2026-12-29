import { NextRequest, NextResponse } from 'next/server'

const PLACEHOLDER_WEBHOOK = 'https://your-n8n-instance.com/webhook/barbercloud'

export async function POST(req: NextRequest) {
    try {
        const body = await req.json()
        const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : ''

        if (!transcript) {
            return NextResponse.json(
                { ok: false, handled: false, message: 'Transcripción vacía' },
                { status: 400 }
            )
        }

        const customUrl = typeof body?.webhookUrl === 'string' ? body.webhookUrl.trim() : ''
        const envUrl = (process.env.N8N_WEBHOOK_URL || '').trim()
        const targetUrl = customUrl || (envUrl && envUrl !== PLACEHOLDER_WEBHOOK ? envUrl : '')

        if (!targetUrl) {
            return NextResponse.json({
                ok: true,
                handled: false,
                reason: 'webhook_not_configured',
                message: 'Canal IA externo sin URL configurada; ejecutado con motor local.',
            })
        }

        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 8000)

        try {
            const upstream = await fetch(targetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    source: 'cholobarber_tablet_kiosk',
                    transcript,
                    barbero: body?.barbero ?? null,
                    fecha: body?.fecha ?? null,
                    deviceLabel: body?.deviceLabel ?? null,
                    citasResumen: body?.citasResumen ?? [],
                    timestamp: new Date().toISOString(),
                }),
            })
            clearTimeout(timer)

            if (!upstream.ok) {
                return NextResponse.json({
                    ok: false,
                    handled: false,
                    reason: `upstream_${upstream.status}`,
                    message: `Agente IA respondió ${upstream.status}`,
                })
            }

            let data: any = null
            const contentType = upstream.headers.get('content-type') || ''
            if (contentType.includes('application/json')) {
                data = await upstream.json()
            } else {
                const text = await upstream.text()
                data = { message: text }
            }

            return NextResponse.json({
                ok: true,
                handled: true,
                source: 'ai_agent',
                reply: data?.reply || data?.message || data?.output || 'Petición recibida por el agente IA.',
                refreshAgenda: Boolean(data?.refreshAgenda ?? true),
                data,
            })
        } catch (fetchErr: any) {
            clearTimeout(timer)
            return NextResponse.json({
                ok: false,
                handled: false,
                reason: fetchErr?.name === 'AbortError' ? 'timeout' : 'network_error',
                message: 'No se pudo contactar al canal del agente IA.',
            })
        }
    } catch {
        return NextResponse.json(
            { ok: false, handled: false, message: 'Solicitud inválida' },
            { status: 400 }
        )
    }
}
