# Berdintasuna · Control ambiental

Abre `index.html` con un navegador moderno o usa el archivo autónomo `Berdintasuna.html`. No se necesita conexión ni servidor. Para publicar la versión modular en un alojamiento estático basta con copiar `index.html`, `styles.css`, los cuatro archivos `.js` de la aplicación (incluido `datos.js`) y `vendor/`. El histórico incluido será visible para quien tenga acceso a la página.

## Uso

- **Resumen** compara el interior con Entrada en las mismas horas. El intervalo se aplica a todas las secciones. «Media del garaje» usa los sensores G disponibles en cada hora, «Cuatro sensores» exige las cuatro lecturas. El selector G1, G2 o G3 permite evaluar una zona concreta.
- **Temperatura y HR** muestra la serie diaria u horaria de cada sensor y un mapa de diferencias. Pulsa cualquier celda con medidas para consultar el detalle horario. La tabla de extremos y el gráfico por sensor utilizan los registros propios de cada equipo.
- **Humedad absoluta** compara vapor, presión y rocío. **Ventilación** clasifica las oportunidades históricas de secado con el margen configurado. No desconectes la ventilación obligatoria basándote en el resultado.
- **Condensación** compara cada temperatura del suelo con el punto de rocío del aire de su propia zona y muestra rachas de posible condensación.
- **Diagnóstico** calcula episodios, tendencias, variaciones y correlaciones con desfase. La proyección experimental de HR a una hora usa una regresión lineal sobre la diferencia de presión de vapor, ajustada en el primer 70 % de los pares de horas y evaluada en el 30 % posterior frente a la persistencia. Se refiere a la hora siguiente al último par disponible. **Calidad de datos** identifica ausencias internas y horas con varias lecturas. El cómputo usa horas de reloj: una hora repetida en el cambio estacional pesa una vez. No se interpolan datos.
- **Configuración** permite ajustar el margen de ventilación (±1 hPa) y el umbral de HR (65 %). Los ajustes duran la sesión. La velocidad de ventilación, la calibración y la calidad del aire no se miden.

## Registro de suelo en cada visita

1. En **Condensación → Nueva medición**, indica la fecha y hora del garaje. Es posible registrar una visita posterior al último archivo de aire. Los resultados se actualizarán al importar las lecturas siguientes.
2. Introduce TS1 en el punto G1, TS2 en G2 y TS3 en G3 (°C). Se aceptan coma o punto y hasta dos decimales. Si falta un valor, déjalo en blanco. La última medición disponible de ese punto seguirá vigente.
3. Pulsa **Guardar medición**. Si debes corregir un valor o introducir otra TS del mismo minuto, abre **Historial completo → Editar**. Eliminar un registro vuelve a aplicar el valor anterior hasta la siguiente medición de cada punto.
4. En **Exportar → Libro de Excel** se guarda el historial completo en la hoja `Suelo`, incluso las visitas fuera del filtro. `Suelo horario` y `Condensación` incluyen las comparaciones y los episodios del intervalo y zona seleccionados.

La aplicación considera constante cada TS desde el minuto registrado hasta la siguiente lectura de ese mismo punto. La vigencia no caduca automáticamente a los 15 días. Ejemplo: una TS1 tomada a las 10:30 afectará a las muestras horarias de G1 a partir de las 11:00. La lectura de las 10:00 conservará la TS1 anterior, si la hubiera. No se asigna una temperatura a las horas previas a la primera visita. Los archivos de aire se agrupan por horas de reloj; si contienen minutos, la hora agrupada se representa por su inicio.

En cada punto existe riesgo si **TS − rocío ≤ 0 °C**. No se promedian las tres temperaturas de suelo. En «Todos los puntos» el total cuenta una vez cada hora en que algún punto evaluado presenta riesgo. El denominador son las horas con al menos un punto evaluable. Las rachas se calculan por punto y se interrumpen si falta la medición horaria de aire. «Cuatro sensores» restringe el cálculo a las horas con datos de Entrada y los tres G. El suelo puede variar entre visitas; la estimación no confirma la presencia de agua.

### Transferir datos entre el recolector y otro navegador

Las mediciones de suelo se guardan en el navegador de quien las registra. Para compartirlas, envía el Excel exportado y selecciona **Condensación → Importar suelo** en el dispositivo de destino. También se admite un CSV con encabezado `Fecha y hora;TS1;TS2;TS3` y fechas `dd/mm/aaaa hh:mm` o `aaaa-mm-dd hh:mm`. Si se omite la hora se usa medianoche. Solo se sustituyen valores del mismo minuto y punto. Las celdas vacías conservan los datos existentes. Las eliminaciones o cambios de fecha no se trasladan automáticamente: revisa el historial en el destino.

El historial de aire y el de suelo se importan por separado. Para recuperar ambos desde un mismo Excel, usa también **Importar datos** para la hoja `Lecturas`. Reemplazar o restaurar los datos de aire conserva el registro de suelo.

## Actualización y copia de seguridad

En **Importar datos** selecciona CSV (UTF-8, separador `;`, `,` o tabulador) o Excel. Se incluye una plantilla CSV descargable. Ejemplo:

```csv
Fecha y hora;Sensor;Temperatura (°C);Humedad (%)
2026-12-21 08:00;Entrada;11,5;70
2026-12-21 08:00;G1;19,5;54
```

Se admiten columnas de fecha y hora separadas y fechas `dd/mm/aaaa` o `aaaa-mm-dd`. Si falta la columna Sensor, indica Entrada, G1, G2 o G3 en el nombre del archivo o de la hoja. La humedad debe ser superior a 0 y como máximo 100. Las horas se interpretan según el reloj del registrador. Para actualizar, las filas entrantes de cada sensor y hora sustituyen las previas de ese sensor y hora. La otra opción reemplaza el conjunto completo. Se muestra una revisión antes de aplicar cambios.

El almacenamiento local depende del navegador, el perfil y la ubicación del archivo. **Exportar → Libro de Excel** guarda las lecturas del intervalo elegido y los cálculos. Selecciona «Todo» para guardar una copia completa que podrás volver a importar desde la hoja «Lecturas». «Calidad de datos» permite restaurar el histórico inicial. Los cambios importados no se sincronizan entre dispositivos. Para descargar desde la versión autónoma ábrela directamente en Chrome, Edge o Firefox; algunos visores integrados restringen las descargas.

## Datos y verificación

Histórico publicado por https://garaje-berdintasuna.vercel.app/, consultado el 26/12/2026. `datos.js` guarda hora de reloj codificada como horas desde 1970, sensor, °C y HR. El reloj no se desplaza según la zona del dispositivo.

Ejecuta `node pruebas.cjs` para verificar el cálculo independiente del DOM y `python empaquetar.py` para regenerar el HTML autónomo y el ZIP desde esta carpeta. No se requieren paquetes adicionales. Las dependencias locales incluyen Chart.js, SheetJS, Lucide, jsPDF e Inter con sus licencias en `vendor/`.
