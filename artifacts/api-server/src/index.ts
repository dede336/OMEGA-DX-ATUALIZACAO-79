import { createServer } from "http";
import app from "./app";
import { logger } from "./lib/logger";
import { seedAccounts, seedCustomDigimons, seedCharacterOverrides, activateAllSeededDigimons, deactivateLegacyEntries, syncImagesFromFolder, fixDigimonRarities, deactivateDuplicateEntries } from "./seed.js";
import { inicializadorSistema } from "./lib/systemAccounts.js";
import { initSocket } from "./lib/socket.js";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function main() {
  await seedAccounts();
  await seedCustomDigimons();
  await seedCharacterOverrides();
  await syncImagesFromFolder();
  await activateAllSeededDigimons();
  await deactivateLegacyEntries();
  await deactivateDuplicateEntries();
  await fixDigimonRarities();
  try {
    await inicializadorSistema.garantirContasEspeciais();
  } catch (err) {
    logger.warn({ err }, "garantirContasEspeciais: banco ainda não migrado, pulando inicialização das contas especiais");
  }

  const httpServer = createServer(app);
  initSocket(httpServer);

  httpServer.listen(port, (err?: Error) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ port }, "Server listening");
  });
}

main().catch((err) => {
  logger.error({ err }, "Fatal startup error");
  process.exit(1);
});
