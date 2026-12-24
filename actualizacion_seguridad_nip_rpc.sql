-- =========================================================================
-- SCIE CLP — VALIDACIÓN SEGURA DE NIP EN EL SERVIDOR (OPCIONAL / RECOMENDADO)
-- Ejecutar en Supabase SQL Editor para reforzar la seguridad de acceso.
-- Mantiene compatibilidad total con la tabla configuracion_sistema existente.
-- =========================================================================

create extension if not exists pgcrypto;

create or replace function public.verificar_nip_escolar(p_rol text, p_nip text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_claves jsonb;
    v_rol text := lower(trim(coalesce(p_rol, '')));
    v_nip text := regexp_replace(coalesce(p_nip, ''), '\D', '', 'g');
    v_esperado text := '';
begin
    if length(v_nip) <> 4 then
        return jsonb_build_object('ok', false, 'motivo', 'formato_invalido');
    end if;

    select valor into v_claves
    from public.configuracion_sistema
    where clave = 'claves_acceso'
    limit 1;

    if v_rol = 'direccion' then
        v_esperado := regexp_replace(coalesce(v_claves->>'nipDireccion', '1234'), '\D', '', 'g');
    elsif v_rol = 'profesor' then
        v_esperado := regexp_replace(coalesce(v_claves->>'nipProfesor', '1234'), '\D', '', 'g');
    else
        return jsonb_build_object('ok', false, 'motivo', 'rol_invalido');
    end if;

    if v_esperado = '' then
        return jsonb_build_object('ok', false, 'motivo', 'sin_clave_configurada');
    end if;

    -- Comparación segura mediante digest SHA-256
    if encode(digest(v_nip, 'sha256'), 'hex') = encode(digest(v_esperado, 'sha256'), 'hex') then
        return jsonb_build_object('ok', true, 'rol', v_rol);
    end if;

    return jsonb_build_object('ok', false, 'motivo', 'nip_incorrecto');
end;
$$;

revoke all on function public.verificar_nip_escolar(text, text) from public;
grant execute on function public.verificar_nip_escolar(text, text) to anon, authenticated;

comment on function public.verificar_nip_escolar(text, text) is
    'Valida el NIP de 4 dígitos de Dirección o Profesor del lado del servidor sin exponer la configuración.';
