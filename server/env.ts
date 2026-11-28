// Node bootstrap. Must be the first import of every server entry point.
import net from 'node:net';

// Loads ./.env into process.env.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment (Docker, PaaS).
}

// Node 20's happy-eyeballs gives each address only 250 ms, which times out on
// slower networks (fetch fails with ETIMEDOUT while curl works). Be lenient.
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
