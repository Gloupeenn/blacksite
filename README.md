# BLACKSITE // Private Intelligence Network

Intranet privada de coordinación para un clan de Minecraft 2b2t. Interfaz en GitHub Pages y backend en Supabase.

## Incluye

- Inicio de sesión con email y contraseña.
- Roles: Commander, Intelligence, Operations y Operative.
- Command Center con indicadores y últimas transmisiones.
- Comunicaciones por canales con actualización en vivo (Supabase Realtime).
- Base de informes de inteligencia.
- Registro y planificación de operaciones.
- Registro de amenazas / entidades.
- Dead drops privados entre remitente y destinatario.
- Nómina de miembros y edición de roles por Commander.
- Audit log visible para Commander.
- Row Level Security (RLS) en PostgreSQL.

## Requisitos

- Una cuenta de GitHub.
- Un proyecto de Supabase.
- Un navegador moderno.

## Instalación

### 1. Crear el backend

1. Entrá en https://supabase.com/ y creá un proyecto.
2. Abrí **SQL Editor** en el panel de Supabase.
3. Pegá el contenido completo de `supabase-schema.sql` y ejecutalo.
4. En **Authentication → Providers → Email**, dejá Email habilitado.
5. En **Authentication → Settings**, desactivá el registro público / signups si la opción aparece habilitada. La idea es que solamente el administrador cree las cuentas.
6. En **Project Settings → API**, copiá la Project URL y la `anon` / publishable key.

### 2. Configurar el frontend

1. Abrí `config.js`.
2. Reemplazá `https://TU-PROYECTO.supabase.co` por tu Project URL.
3. Reemplazá `PEGAR_ANON_PUBLIC_KEY` por la clave pública `anon` / publishable.
4. No pegues nunca la `service_role` key en `config.js`, GitHub ni en el navegador.

La anon/publishable key está diseñada para estar en el frontend; la protección real la hacen Auth y las políticas RLS del SQL.

### 3. Crear al Commander

1. En Supabase, abrí **Authentication → Users → Add user**.
2. Creá tu cuenta con email y contraseña. No hace falta habilitar confirmación automática para este primer alta si no querés.
3. El trigger crea automáticamente su fila en `profiles`.
4. En SQL Editor, ejecutá lo siguiente reemplazando el email:

```sql
update public.profiles
set callsign = 'TU_CALLSIGN',
    department = 'COMMAND',
    role = 'commander',
    active = true
where id = (
  select id from auth.users where email = 'TU_EMAIL'
);
```

### 4. Crear los demás miembros

Creá cada cuenta desde **Authentication → Users → Add user**. Usá contraseñas temporales fuertes y compartilas por un canal seguro; idealmente cada integrante debe cambiarlas al ingresar si tu flujo de alta lo permite. El trigger crea cada perfil con rol `operative`. Después, desde **Personnel**, el Commander puede asignar departamento y rol.

No habilites registro público: cualquier cuenta nueva que consiguiera registrarse podría obtener acceso de miembro por el trigger.

### 5. Publicar en GitHub Pages

1. Creá un repositorio, por ejemplo `blacksite`.
2. Subí `index.html`, `styles.css`, `app.js`, `config.js` y `supabase-schema.sql`.
3. Abrí **Settings → Pages**.
4. En **Build and deployment**, elegí `Deploy from a branch`.
5. Elegí `main` y `/ (root)`, guardá.
6. Esperá la URL publicada por GitHub Pages.

## Roles y permisos

| Rol | Acceso |
|---|---|
| Commander | Todo, administración de personal y auditoría |
| Intelligence | Crear y actualizar informes y amenazas |
| Operations | Crear y actualizar operaciones |
| Operative | Comunicaciones, consulta de registros y dead drops |

La lectura de informes, operaciones y amenazas está habilitada para todos los miembros activos del clan. Los niveles de clasificación son etiquetas organizativas dentro de esa base común, no compartimentos de seguridad independientes. Los niveles de clasificación son etiquetas organizativas dentro de esa base común, no compartimentos de seguridad independientes. Si querés que SECRET y TOP SECRET sean realmente visibles solo para determinados roles, hay que añadir políticas RLS por fila y filtros de interfaz.

## Seguridad: importante

- GitHub Pages sirve archivos públicos. No guardes secretos, claves privadas ni contraseñas en el repositorio.
- Supabase Auth gestiona las sesiones. RLS limita lo que cada usuario puede leer o modificar.
- Los mensajes de chat y dead drops viajan por HTTPS y están protegidos por autenticación y permisos de base de datos, pero **no tienen cifrado de extremo a extremo** en esta versión. No los uses para credenciales ni información que requiera secreto criptográfico fuerte.
- Un administrador del proyecto Supabase puede acceder a los datos. La plataforma no es anónima frente al administrador del backend.
- Los registros de auditoría no pueden editarse/borrarse desde el cliente normal, pero un administrador de base de datos puede hacerlo.
- No almacenes datos personales reales de terceros, contraseñas de Minecraft, tokens de sesión ni información obtenida sin autorización.
- El proyecto no se conecta automáticamente a 2b2t ni verifica jugadores: los registros se cargan manualmente.

## Solución de problemas

**"SYSTEM NOT CONFIGURED"**: revisá `config.js`, la URL y la clave pública.

**"Invalid login credentials"**: revisá email y contraseña en Authentication → Users.

**"relation does not exist"**: no ejecutaste `supabase-schema.sql` completo.

**No puedo crear informes u operaciones**: revisá que el usuario tenga el rol correspondiente en `profiles`.

**Veo la interfaz pero no aparecen datos**: comprobá que el usuario exista en `profiles`, tenga `active = true` y que las políticas RLS estén instaladas.

## Desarrollo

Es una aplicación estática sin proceso de compilación. Para probarla localmente, serví la carpeta con cualquier servidor HTTP estático; no es necesario instalar Node.
