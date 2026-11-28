// Loads ./.env into process.env. Must be the first import of every entry point.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment (Docker, PaaS).
}
