# CineMax · Addon inicial para Tavo TV / Nuvio

Esta versión es un **prototipo funcional de catálogo** para clientes que implementan el protocolo de addons de Nuvio/Stremio.

## Qué incluye
- Catálogo de películas etiquetadas por Internet Archive con la marca Public Domain Mark 1.0.
- Búsqueda por título.
- Filtro básico de géneros detectados en los metadatos.
- Carátulas, sinopsis, año y ficha.
- Reproducción solo cuando el registro confirma la marca de dominio público y hay un archivo MP4 compatible.
- Subtítulos: el endpoint existe, pero todavía devuelve una lista vacía.

## Requisitos
- Node.js 18 o superior.
- Una plataforma de hosting que permita ejecutar un servicio Node.js y entregue una URL HTTPS pública.

## Ejecutar localmente
```bash
npm install
npm start
```
Abrir `http://localhost:7000/manifest.json` para comprobar el manifiesto.

## Publicar
Sube estos archivos a un repositorio y despliega como servicio web Node.js:
- Build command: `npm install`
- Start command: `npm start`

Cuando el hosting asigne una URL HTTPS, configura la variable `BASE_URL` con esa URL (sin `/manifest.json`). El addon debe quedar accesible en:
`https://TU-DOMINIO/manifest.json`

Luego pega esa dirección en Tavo TV → Ajustes → Addons → Añadir addon con URL.

## Límites importantes
- Este proyecto no incorpora enlaces de Kindo, PelisPlus, Cuevana ni servidores de Xuper TV. Solo se pueden añadir proveedores si autorizan expresamente la integración y proporcionan una API o enlaces de reproducción permitidos.
- Internet Archive puede tener registros incompletos, enlaces caídos o formatos no compatibles. El addon verifica la etiqueta de dominio público en la ficha antes de mostrar un stream, pero la disponibilidad del archivo puede cambiar.
- Los metadatos dependen de Internet Archive; no se usa TMDB ni una API privada.
- Los favoritos se gestionan desde Tavo TV si la aplicación los ofrece; el protocolo de catálogo no guarda favoritos por sí solo.
- Este primer corte es solo para películas. Series y subtítulos se pueden añadir en una versión posterior.
