import nextEnv from "@next/env";
import { createHash, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";

nextEnv.loadEnvConfig(process.cwd());

function parseArgs(args) {
  const emails = [];
  let runId = "base";
  let allowRemote = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--email" && args[index + 1]) emails.push(args[++index]);
    else if (arg.startsWith("--email=")) emails.push(arg.slice("--email=".length));
    else if (arg.startsWith("--run-id=")) runId = arg.slice("--run-id=".length);
    else if (arg === "--allow-remote") allowRemote = true;
    else throw new Error(`Argumento no reconocido: ${arg}`);
  }
  return { emails: [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))], runId, allowRemote };
}

function localDatabaseHost() {
  if (process.env.DATABASE_URL) return new URL(process.env.DATABASE_URL).hostname;
  return process.env.DB_HOST || "";
}

function createPool() {
  if (process.env.DATABASE_URL) return mysql.createPool(process.env.DATABASE_URL);
  const { DB_HOST, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
  if (!DB_HOST || !DB_NAME || !DB_USER || !DB_PASSWORD) throw new Error("Falta configurar la base local en .env.local.");
  return mysql.createPool({ host: DB_HOST, port: Number(process.env.DB_PORT || 3306), database: DB_NAME, user: DB_USER, password: DB_PASSWORD, waitForConnections: true, connectionLimit: 2 });
}

const profiles = [
  { ageDays: 2, weight: 0.85, length: 28, width: 20, height: 12, value: 18.5 },
  { ageDays: 5, weight: 1.35, length: 32, width: 24, height: 14, value: 34.0 },
  { ageDays: 12, weight: 0.55, length: 18, width: 14, height: 8, value: 12.75 },
  { ageDays: 31, weight: 2.25, length: 40, width: 25, height: 20, value: 58.0 },
];

async function main() {
  const { emails, runId, allowRemote } = parseArgs(process.argv.slice(2));
  if (!emails.length) throw new Error("Indica una o más cuentas de prueba con --email cliente@ejemplo.test.");
  if (!/^[a-z0-9-]{1,12}$/i.test(runId)) throw new Error("--run-id solo acepta 1 a 12 letras, números o guiones.");
  const host = localDatabaseHost().toLowerCase();
  const isLocal = new Set(["localhost", "127.0.0.1", "::1"]).has(host);
  if (!isLocal && !allowRemote) throw new Error("La base configurada es remota. Confirma esta acción agregando --allow-remote.");
  if (process.env.NODE_ENV === "production" && !allowRemote) throw new Error("NODE_ENV=production; agrega --allow-remote solo si confirmaste que son cuentas de prueba.");

  const pool = createPool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (isLocal) {
      // Keep the small operational catalog aligned with the normal MIA receipt flow in development.
      await connection.execute(`
        INSERT INTO users (public_id,email_normalized,password_hash,full_name,status,created_at,updated_at)
        VALUES (?,'system@keygo.local','NO_INTERACTIVE_LOGIN','Sistema KeyGo','SYSTEM',NOW(3),NOW(3))
        ON DUPLICATE KEY UPDATE full_name=VALUES(full_name)`, [randomUUID()]);
      await connection.execute(`
        INSERT INTO warehouses (public_id,code,name,country_code,timezone,address_line1,address_line2,city,state_region,postal_code,active)
        VALUES (?,'MIA','Bodega Miami','US','America/New_York','5145 Firestone Aly',NULL,'St. Cloud','Florida','34771',TRUE)
        ON DUPLICATE KEY UPDATE name=VALUES(name),address_line1=VALUES(address_line1),city=VALUES(city),state_region=VALUES(state_region),postal_code=VALUES(postal_code),active=TRUE`, [randomUUID()]);
      await connection.execute(`
        INSERT INTO warehouse_locations (warehouse_id,code,type,active)
        SELECT id,'MIA-RECEPCION','RECEIVING',TRUE FROM warehouses WHERE code='MIA'
        ON DUPLICATE KEY UPDATE active=TRUE`);
      await connection.execute(`
        INSERT INTO carriers (code,name,normalization_rules,active)
        VALUES ('UPS','UPS',JSON_OBJECT(),TRUE)
        ON DUPLICATE KEY UPDATE name=VALUES(name),active=TRUE`);
    }

    const [customers] = await connection.execute(`
      SELECT c.id customerId,c.public_id publicId,u.email_normalized email,u.full_name fullName,l.code lockerCode
      FROM customers c
      JOIN users u ON u.id=c.user_id AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
      JOIN lockers l ON l.customer_id=c.id AND l.status='ACTIVE'
      WHERE u.email_normalized IN (${emails.map(() => "?").join(",")})`, emails);
    const found = new Set(customers.map((customer) => customer.email));
    const missing = emails.filter((email) => !found.has(email));
    if (missing.length) throw new Error(`No se encontró cuenta activa, verificada y con casillero para: ${missing.join(", ")}`);

    const [[systemUser]] = await connection.query("SELECT id FROM users WHERE email_normalized='system@keygo.local' LIMIT 1");
    const [[warehouse]] = await connection.query("SELECT id FROM warehouses WHERE code='MIA' AND active=TRUE LIMIT 1");
    const [[location]] = await connection.query("SELECT id FROM warehouse_locations WHERE code='MIA-RECEPCION' AND active=TRUE LIMIT 1");
    const [[carrier]] = await connection.query("SELECT id FROM carriers WHERE code='UPS' AND active=TRUE LIMIT 1");
    if (!systemUser || !warehouse || !location || !carrier) throw new Error("No se pudo preparar el catálogo local de Miami.");

    const result = [];
    for (const customer of customers) {
      const customerTag = createHash("sha256").update(`${customer.email}:${runId}`).digest("hex").slice(0, 8).toUpperCase();
      const customerResults = [];
      for (const [index, profile] of profiles.entries()) {
        const sequence = String(index + 1).padStart(2, "0");
        const tracking = `KGTEST${customerTag}${runId.toUpperCase()}${sequence}`;
        const packageCode = `KG-P-${customerTag}${runId.toUpperCase()}${sequence}`;
        const prealertCode = `KG-A-${customerTag}${runId.toUpperCase()}${sequence}`;
        const [existing] = await connection.execute("SELECT id,code,customer_id FROM packages WHERE tracking_normalized=? LIMIT 1 FOR UPDATE", [tracking]);
        if (existing.length) {
          if (Number(existing[0].customer_id) !== Number(customer.customerId)) throw new Error(`Tracking semilla ocupado por otro cliente: ${tracking}`);
          customerResults.push({ packageCode: existing[0].code, tracking, created: false });
          continue;
        }

        const receivedAt = new Date(Date.now() - profile.ageDays * 24 * 60 * 60 * 1000);
        const [prealertResult] = await connection.execute(`
          INSERT INTO prealerts (public_id,code,customer_id,carrier_id,tracking_raw,tracking_normalized,store,description,declared_value,currency,status,created_at,updated_at)
          VALUES (?,?,?,?,?,?,'KeyGo QA',?,?,'USD','RECEIVED',?,?)`, [
          randomUUID(), prealertCode, customer.customerId, carrier.id, tracking, tracking, `Paquete de prueba para consolidación ${sequence}`, profile.value, receivedAt, receivedAt,
        ]);
        const prealertId = Number(prealertResult.insertId);
        const [packageResult] = await connection.execute(`
          INSERT INTO packages (public_id,code,customer_id,prealert_id,carrier_id,tracking_raw,tracking_normalized,warehouse_id,location_id,logistic_status,received_at,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,'RECEIVED_USA',?,?)`, [
          randomUUID(), packageCode, customer.customerId, prealertId, carrier.id, tracking, tracking, warehouse.id, location.id, receivedAt, receivedAt,
        ]);
        const packageId = Number(packageResult.insertId);
        await connection.execute(`
          INSERT INTO package_measurements (package_id,weight_kg,length_cm,width_cm,height_cm,input_unit,actor_id,measured_at)
          VALUES (?,?,?,?,?,'METRIC',?,?)`, [packageId, profile.weight, profile.length, profile.width, profile.height, systemUser.id, receivedAt]);
        await connection.execute(`
          INSERT INTO package_movements (package_id,from_location_id,to_location_id,actor_id,reason,created_at)
          VALUES (?,NULL,?,?,?,?)`, [packageId, location.id, systemUser.id, "Recepción de paquete de prueba en Miami", receivedAt]);
        await connection.execute(`
          INSERT INTO package_events (package_id,event_code,to_status,actor_id,occurred_at,customer_visible,observation)
          VALUES (?,'RECEIVED_USA','RECEIVED_USA',?,?,TRUE,'Paquete de prueba recibido e identificado en Miami')`, [packageId, systemUser.id, receivedAt]);
        customerResults.push({ packageCode, tracking, daysInWarehouse: profile.ageDays, created: true });
      }
      result.push({ lockerCode: customer.lockerCode, packages: customerResults });
    }

    await connection.commit();
    console.log(JSON.stringify({ ok: true, environment: isLocal ? "local" : "remote", runId, packagesPerAccount: profiles.length, accounts: result }, null, 2));
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "No se pudieron crear las semillas.");
  process.exitCode = 1;
});
