import assert from "node:assert/strict";
import { authorize } from "../app/admin-session.ts";
import { digest } from "../app/spin.ts";
const pass = crypto.randomUUID(),
  key = await digest(pass);
const req = new Request("http://127.0.0.1/api", {
  headers: { "x-admin-key": "Bearer " + pass },
});
for (const stage of ["production", "invalid"]) {
  const result = await authorize(req, null, "login", {
    SORTIVA_STAGE: stage,
    ADMIN_SHA256: key,
  });
  assert.equal(result.status, 403);
  console.log("PASS ambiente", stage, "recusa credencial local");
}
assert.equal(
  (
    await authorize(req, null, "login", {
      SORTIVA_STAGE: "production",
      ADMIN_PRODUCTION_SHA256: key,
    })
  ).status,
  403,
);
console.log("PASS produção exige HTTPS");
