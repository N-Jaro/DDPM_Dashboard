import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgresql://ddpm:ddpm_secret@localhost:5432/ddpm_drought",
});

export async function waitForDb(retries = 20, delayMs = 1500): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch {
      if (i === retries - 1) throw new Error("Database connection failed");
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
