// Database backup export for 2gist.
// Usage: DATABASE_URL=<pooled connection string> node scripts/backup.mjs [out.json]
// Uses Neon's SQL HTTP endpoint directly, so no driver package is needed.
// Push subscription keys are intentionally excluded (devices re-subscribe);
// typing signals are ephemeral and skipped.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

function sqlEndpoint() {
  const url = new URL(databaseUrl);
  const host = url.hostname.replace(/-pooler\./, ".");
  return "https://" + host + "/sql";
}

async function sql(query, params = []) {
  const res = await fetch(sqlEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": databaseUrl,
    },
    body: JSON.stringify({ query, params }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const hint = data && (data.message || data.error || res.statusText);
    throw new Error("database error: " + hint);
  }
  const rows = (data && data.rows) || [];
  const fields = (data && data.fields) || [];
  return rows.map((row) => {
    if (!Array.isArray(row)) return row;
    const obj = {};
    fields.forEach((field, i) => {
      obj[field.name] = row[i];
    });
    return obj;
  });
}

const dump = { exported_at: new Date().toISOString(), service: "2gist-backup" };
for (const table of [
  "profiles",
  "conversations",
  "conversation_members",
  "messages",
  "message_reactions",
  "blocks",
  "reports",
]) {
  dump[table] = await sql("select * from public." + table + " limit 100000");
}
dump.client_errors = await sql(
  "select id, user_id, message, url, created_at from public.client_errors order by created_at desc limit 500",
);
dump.push_subscriptions = await sql(
  "select user_id, created_at, last_seen_at from public.push_subscriptions limit 100000",
);

// Retention: client error logs older than 30 days are pruned after export.
await sql("delete from public.client_errors where created_at < now() - interval '30 days'");

const outPath = process.argv[2] || "backup.json";
mkdirSync(dirname(outPath) || ".", { recursive: true });
writeFileSync(outPath, JSON.stringify(dump, null, 2));
const counts = Object.fromEntries(
  Object.entries(dump)
    .filter(([, v]) => Array.isArray(v))
    .map(([k, v]) => [k, v.length]),
);
console.log("backup written to", outPath, JSON.stringify(counts));
