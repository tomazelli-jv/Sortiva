import { demoDb, readCode } from "./buyer-demo.mjs";
const { db, secret } = demoDb();
try {
  console.log(readCode(db, secret) ?? "Não há código de teste ativo.");
} finally {
  db.close();
}
