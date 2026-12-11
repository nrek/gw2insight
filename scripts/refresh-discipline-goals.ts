import { getDb } from "../lib/db";
import { refreshGoalCatalog } from "../lib/insight/discipline-goals";

async function main() {
  const db = getDb();
  try {
    const result = await refreshGoalCatalog(db, { force: true });
    console.log(
      result
        ? `Indexed ${result.recipes} discipline/recipe pairs; ${result.excluded} public recipes are not supported or have no public output name.`
        : "Recipe refresh is already running or was attempted recently.",
    );
  } finally {
    db.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Recipe refresh failed.");
  process.exitCode = 1;
});
