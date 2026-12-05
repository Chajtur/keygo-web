# Semillas locales de paquetes de prueba

El script `scripts/seed-test-packages.mjs` crea cuatro paquetes recibidos en Miami por cada cuenta de cliente indicada. Genera preregistro, tracking de prueba, mediciones, movimiento de bodega y evento visible para que se puedan probar el listado del cliente, cotización, consolidación, planificación del despacho e impresión del código de barras. Uno de los paquetes queda con 31 días de antigüedad para revisar la alerta de bodega.

El script es idempotente para la combinación de cuenta y `run-id`: volver a ejecutarlo no duplica sus trackings. Para generar otro grupo, se puede usar un `run-id` distinto. Por defecto solo acepta conexiones MySQL a `localhost`, `127.0.0.1` o `::1`. Para una base remota requiere la bandera explícita `--allow-remote` y correos de cuenta proporcionados en la misma invocación.

En PowerShell, desde `keygo-web`:

```powershell
npm.cmd run seed:test-packages -- --email cliente.prueba@example.test
```

Para varias cuentas, repetir `--email`. Para crear un grupo adicional en una cuenta ya sembrada, pasar otro identificador corto:

```powershell
npm.cmd run seed:test-packages -- --email cliente.prueba@example.test --run-id lote2
```

Para usarlo en una base remota, verifica los correos de prueba y agrega `--allow-remote`:

```powershell
npm.cmd run seed:test-packages -- --email cliente.prueba@example.test --allow-remote
```

Las cuentas deben existir en la base local, tener el correo verificado y un casillero activo. El script no crea solicitudes, consolidaciones ni despachos: esos pasos se realizan desde la aplicación durante la prueba.
