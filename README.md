# Bitácora - App de Notas

Aplicación web personal de tareas y notas con un diseño editorial. Pensada para organizar el día sin complicaciones: lo que hay que hacer hoy, mañana y después, más un espacio para notas.

Demo: https://ais-pre-6f5cod32drfbco32bsv2au-8881772178.us-east1.run.app

## Qué incluye
- Listas Hoy, Mañana y Después, con arrastrar y soltar entre ellas.
- Contextos y grupos para separar áreas de la vida o del trabajo.
- Notas, con buscador.
- Racha, almanaque y sellos.
- Atajos de teclado.
- Exportar e importar tus datos en JSON.

## Dos formas de usarla
- **Con cuenta de Google:** tus tareas y notas se guardan en la nube y puedes abrirlas desde cualquier dispositivo.
- **Sin cuenta (modo de prueba):** todo queda guardado solo en el navegador que estás usando. Si borras el historial del navegador, se pierde, y no se sincroniza con otros dispositivos.

## Privacidad: lee esto antes de usarla

Este es un proyecto personal, no un servicio comercial. Con cuenta, estas son las condiciones:

- **Dónde se guardan los datos:** en Cloud Firestore (Google Firebase), asociados a tu cuenta de Google. Google cifra los datos en tránsito y en reposo.
- **Quién puede verlos desde la app:** solo tu cuenta. Otros usuarios no pueden ver tus notas.
- **Lo que no es:** no es completamente privado. No hay cifrado de extremo a extremo. Quien administra el proyecto de Firebase tiene acceso técnico a la base de datos y a los correos de las cuentas registradas.
- **Qué no guardar:** contraseñas, datos bancarios, documentos de identidad, información médica ni nada que no quieras que alguien pueda llegar a ver.
- **Terceros:** la app no usa analítica ni rastreadores. Google actúa como proveedor de la infraestructura (inicio de sesión y base de datos).
- **Tu control:** puedes exportar tus datos en JSON y eliminar tu cuenta y tus datos desde la propia app.
- **Sin garantías:** es un proyecto personal y puede cambiar, tener errores o dejar de estar disponible. Exporta una copia de vez en cuando.

## Tecnología
- React, generado y desplegado con Google AI Studio.
- Firebase Authentication (inicio de sesión con Google).
- Cloud Firestore, con un documento por usuario (`users/{uid}`).
- Reglas de seguridad en `firestore.rules`: todo está denegado por defecto y cada usuario solo puede leer y escribir su propio documento.

## Seguridad
- La configuración web de Firebase (`firebase-applet-config.json`, incluida su `apiKey`) es pública por diseño. Identifica el proyecto, no da acceso a los datos. La protección real está en las reglas de Firestore.
- GitHub puede mostrar una alerta de "secreto detectado" por esa clave. Es un falso positivo.
- No hay claves privadas en este repositorio.
- Si encuentras un problema de seguridad, abre un issue sin incluir datos sensibles.

## Ejecutar tu propia copia

Necesitas tu propio proyecto de Firebase. Los comandos son los habituales de un proyecto con Node.js; confirma los nombres exactos en `package.json`.

1. Crea un proyecto en Firebase y registra una app web.
2. Activa Authentication con el proveedor Google.
3. Crea una base de datos Cloud Firestore y publica las reglas de `firestore.rules`.
4. Reemplaza el contenido de `firebase-applet-config.json` por la configuración de tu app web.
5. Instala dependencias y arranca en local:
```bash
npm install
npm run dev
```
6. En Authentication > Settings > Authorized domains, agrega el dominio donde vayas a publicarla.

## Estado del proyecto

En desarrollo activo, de uso personal y con amigos.
