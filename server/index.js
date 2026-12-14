const dotenv = require("dotenv");
dotenv.config();
const app = require("./src/app");

const port = Number(process.env.PORT) || 3001;
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Elemental World API listening on port ${port}`);
});

function shutdown() {
  server.close((error) => {
    if (error) {
      console.error("API shutdown failed:", error);
      process.exitCode = 1;
    }
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
