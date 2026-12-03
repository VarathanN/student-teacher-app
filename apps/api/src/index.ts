import { jwtSecret } from "./config.js";
import { prisma } from "./db.js";
import app from "./app.js";

const port = Number(process.env.PORT || 3001);
jwtSecret();

const server = app.listen(port, () => {
  console.log(`Daily Learning API listening on http://localhost:${port}`);
});

async function shutdown(): Promise<void> {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
