import { demoDb, seed } from "./buyer-demo.mjs";
const ctx = demoDb();
try {
  console.log("Pedidos de teste adicionados:", (await seed(ctx)).length);
} finally {
  ctx.db.close();
}
