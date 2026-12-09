# Formato del QR del terreno (TT1)

El QR que va en el plano es un **enlace normal**. Si se escanea con la cámara del teléfono abre TopoTerreno
(o su página, si no está instalada). Los datos del terreno van **después del `#`**: esa parte no viaja a
ningún servidor, se queda en el teléfono.

```
https://zavalatopografia.github.io/topoterreno/#TT1*15N*ITRF2008*+48753012+184507099+4040+425-1052+3476*M-1/M-2/M-3*Lote%205
```

La dirección antes del `#` puede cambiar (subdominio propio, otra página); la app lee el terreno con
cualquier dirección. Lo que importa es lo de después del `#`.

## Campos

Separados por `*`, en este orden:

| # | Campo | Ejemplo | Notas |
|---|---|---|---|
| 0 | Versión del formato | `TT1` | Una app que solo conoce TT1 avisa "actualiza la app" si ve `TT2`. |
| 1 | Zona UTM con hemisferio | `15N`, `19S` | Como en GeoConvert y EPSG. Las letras de banda MGRS (`15Q`) **no** se aceptan. `-` solo si el marco es `LOCAL`. |
| 2 | Marco de referencia | `ITRF2008`, `WGS84`, `SIRGAS`, `NAD83`, `LOCAL` | **Obligatorio.** Sin espacios ni signos. Con él la app dice si el plano se puede comparar con el GPS. |
| 3 | Vértices | `+48753012+184507099+4040+425…` | En **centímetros**, enteros, cada número con su signo. El primer par es el vértice 1 completo (Este, Norte); los siguientes pares son la diferencia con el vértice anterior. |
| 4 | Nombres de los vértices | `M-1/M-2/M-3` | Separados por `/`. Vacío = `1`, `2`, `3`… Lo que no sea `0-9 A-Z $ + - . :` va como en las direcciones web (`%2F`, `%C3%81`). |
| 5 | Nombre del terreno | `Lote%205` | Codificado como en las direcciones web (UTF-8). Hasta 60 letras. |

Campos de más (6, 7…) se ignoran: quedan para versiones futuras compatibles.

### Por qué así

- **Diferencias en centímetros:** los lados de un terreno miden metros o decenas de metros, así que cada
  vértice ocupa unas 8 cifras en lugar de 20. Se redondea cada vértice al centímetro **antes** de restar,
  así que el error no se acumula (máximo 5 mm por coordenada).
- **Signo en cada número:** separa los números sin otro carácter.
- **Caracteres del modo alfanumérico del QR** (`0-9 A-Z $%*+-./:`): los campos 0 a 4 entran en ese modo
  (5.5 bits por carácter en lugar de 8), así que el QR queda más chico y más fácil de leer. El nombre va en
  modo de bytes (UTF-8). Un terreno de 30 vértices cabe en un QR versión 15 o menor con corrección M.

## Lo que NO lleva

- **Datos personales:** ni el nombre del dueño, ni teléfono, ni dirección. El nombre del terreno debe ser
  algo como "Lote 5" o "Parcela 12".
- Superficie, rumbos ni distancias: la app los calcula de los vértices.
- Fotos ni estados de las mojoneras: eso se queda en el teléfono de quien lo usa.

## Ejemplo armado a mano

| Vértice | Este | Norte | En cm | Lo que se escribe |
|---|---|---|---|---|
| M-1 | 487530.12 | 1845070.99 | 48753012, 184507099 | `+48753012+184507099` |
| M-2 | 487570.52 | 1845075.24 | 48757052, 184507524 | `+4040+425` |
| M-3 | 487560.00 | 1845110.00 | 48756000, 184511000 | `-1052+3476` |

Las pruebas (`pruebas/topoterreno/formato-tt.test.js`) revisan este ejemplo.

## Aviso que muestra la app

Lo que se ve con el GPS del teléfono es aproximado (3 a 5 m). No es un plano oficial: para un plano legal se
contrata a un topógrafo.
