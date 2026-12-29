import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import bcrypt from 'bcryptjs'

export async function POST(request: Request) {
    try {
        const { email, password } = await request.json()

        if (!email || !password) {
            return NextResponse.json(
                { error: 'Email y contraseña son requeridos' },
                { status: 400 }
            )
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
        
        const supabase = createClient(supabaseUrl, supabaseServiceKey, {
            auth: { persistSession: false }
        })

        // Buscar el usuario administrador por email
        const { data: admins, error } = await supabase
            .from('usuarios_admin')
            .select('*')
            .eq('email', email.trim().toLowerCase())
            .limit(1)

        if (error) {
            console.error('Error fetching admin user:', error)
            return NextResponse.json(
                { error: 'Error del servidor al buscar el usuario' },
                { status: 500 }
            )
        }

        const admin = admins?.[0] as any

        if (!admin || !admin.password_hash) {
            return NextResponse.json(
                { error: 'Credenciales incorrectas' },
                { status: 401 }
            )
        }

        if (admin.activo === false) {
            return NextResponse.json(
                { error: 'Cuenta deshabilitada. Contacte al soporte.' },
                { status: 403 }
            )
        }

        // Comparar clave con hash bcrypt en el servidor
        const isValid = await bcrypt.compare(password, admin.password_hash)

        if (!isValid) {
            return NextResponse.json(
                { error: 'Credenciales incorrectas' },
                { status: 401 }
            )
        }

        // Remover password_hash antes de retornar
        const { password_hash, ...adminData } = admin

        const response = NextResponse.json({
            success: true,
            user: adminData
        })

        // Establecer cookie de sesión de administración segura (HTTP-Only)
        response.cookies.set('admin_session', JSON.stringify({
            id: admin.id,
            email: admin.email,
            rol: admin.rol,
            sucursal_id: admin.sucursal_id
        }), {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 60 * 60 * 24 * 7 // 7 días
        })

        return response

    } catch (err: any) {
        console.error('[POST /api/auth/login-admin] Error:', err)
        return NextResponse.json(
            { error: 'Error interno del servidor durante el login' },
            { status: 500 }
        )
    }
}
