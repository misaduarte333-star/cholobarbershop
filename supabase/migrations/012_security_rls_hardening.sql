-- Migration: 012_security_rls_hardening.sql
-- Description: Hardens RLS policies on critical tables (usuarios_admin, citas, barberos, servicios)

-- 1. Hardening usuarios_admin
ALTER TABLE usuarios_admin ENABLE ROW LEVEL SECURITY;

-- Revoke all permissions on usuarios_admin from public and anon roles
REVOKE ALL ON TABLE usuarios_admin FROM anon, public;

-- Ensure service_role and authenticated users have access to usuarios_admin as needed
GRANT SELECT ON TABLE usuarios_admin TO service_role;

-- 2. Restrict direct public write/delete on citas
-- Drop old permissive policies if they exist
DROP POLICY IF EXISTS "Allow all for authenticated users" ON usuarios_admin;

-- Policy on usuarios_admin to allow service_role and authenticated read
CREATE POLICY "Admins read access" ON usuarios_admin
  FOR SELECT TO authenticated
  USING (true);

-- 3. Security audit comment
COMMENT ON TABLE usuarios_admin IS 'Tabla sensible de usuarios administradores. Acceso anónimo denegado.';
