import { createBrowserClient } from '@supabase/ssr'
import type { Database } from './types'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

let browserClient: ReturnType<typeof createBrowserClient<Database>> | null = null

function assertSupabaseEnv(url?: string, key?: string): asserts url is string {
    if (!url || !key || url === 'undefined' || !url.startsWith('http')) {
        throw new Error(
            'Faltan variables de entorno de Supabase (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).'
        )
    }
}

export function createClient(): ReturnType<typeof createBrowserClient<Database>> {
    const isBrowser = typeof window !== 'undefined'

    if (isBrowser && browserClient) return browserClient

    assertSupabaseEnv(SUPABASE_URL, SUPABASE_ANON_KEY)

    const client = createBrowserClient<Database>(
        SUPABASE_URL,
        SUPABASE_ANON_KEY!
    )

    if (isBrowser) browserClient = client
    return client
}

export function createServerClient(supabaseUrl: string, supabaseKey: string) {
    assertSupabaseEnv(supabaseUrl, supabaseKey)
    return createBrowserClient<Database>(supabaseUrl, supabaseKey)
}
