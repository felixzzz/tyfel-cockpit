import { runQuery } from '@/db/pg-client';
import { MASTER_RECIPES } from '@/db/seed-recipes';
import { MASTER_INGREDIENTS_SEED, RECIPE_INGREDIENT_LINES_SEED } from './seed-data';

const query = runQuery;
const execute = runQuery;

export function sqlEscape(val: string): string {
  return val.replace(/'/g, "''");
}

export function computeEffectiveUnitCost(
  purchasePrice: number,
  purchaseQty: number,
  yieldPct: number
): number {
  const safeQty = Math.max(0.0001, Number(purchaseQty) || 1);
  const safeYield = Math.max(1, Math.min(100, Number(yieldPct) || 100)) / 100;
  return Number(purchasePrice) / (safeQty * safeYield);
}

const globalForRecipesCogs = globalThis as unknown as {
  __fnbRecipesCogsEnsured?: boolean;
  __fnbRecipesCogsEnsuringPromise?: Promise<void> | null;
};

/**
 * Ensures `dim_ingredients` and `fact_recipe_ingredients` exist and are seeded.
 * Memoized on `globalThis` so DDL only runs once per server process.
 */
export async function ensureRecipesCogsTables(): Promise<void> {
  if (globalForRecipesCogs.__fnbRecipesCogsEnsured) {
    return;
  }
  if (globalForRecipesCogs.__fnbRecipesCogsEnsuringPromise) {
    return globalForRecipesCogs.__fnbRecipesCogsEnsuringPromise;
  }

  const initPromise = (async () => {
    await execute(`
      CREATE TABLE IF NOT EXISTS dim_ingredients (
        ingredient_id VARCHAR PRIMARY KEY,
        ingredient_name VARCHAR,
        category VARCHAR,
        supplier_name VARCHAR,
        purchase_unit_label VARCHAR,
        purchase_qty DOUBLE,
        base_unit VARCHAR,
        purchase_price DOUBLE,
        previous_price DOUBLE DEFAULT 0,
        yield_pct DOUBLE,
        updated_at VARCHAR
      );
    `);

    try {
      await execute(`ALTER TABLE dim_ingredients ADD COLUMN IF NOT EXISTS previous_price DOUBLE DEFAULT 0`);
    } catch {
      // column already exists
    }

    await execute(`
      CREATE TABLE IF NOT EXISTS fact_recipe_ingredients (
        line_id VARCHAR PRIMARY KEY,
        recipe_id VARCHAR,
        ingredient_id VARCHAR,
        component_role VARCHAR,
        qty_per_serving DOUBLE,
        prep_notes VARCHAR
      );
    `);

    const countRows = await query<{
      cnt: number;
      line_cnt: number;
      rec_cnt: number;
      veggieway_seeded: number;
      mismatched_names: number;
    }>(`
      SELECT
        (SELECT COUNT(*) FROM dim_ingredients) AS cnt,
        (SELECT COUNT(*) FROM fact_recipe_ingredients) AS line_cnt,
        (SELECT COUNT(*) FROM dim_recipes) AS rec_cnt,
        (SELECT COUNT(*) FROM dim_ingredients WHERE ingredient_id = 'ING-BUMBU-NASMIGOR') AS veggieway_seeded,
        (SELECT COUNT(*) FROM dim_recipes WHERE canonical_name != item_name) AS mismatched_names
    `);

    const ingCount = Number(countRows[0]?.cnt ?? 0);
    const lineCount = Number(countRows[0]?.line_cnt ?? 0);
    const recCount = Number(countRows[0]?.rec_cnt ?? 0);
    const veggiewaySeeded = Number(countRows[0]?.veggieway_seeded ?? 0);
    const mismatchedNames = Number(countRows[0]?.mismatched_names ?? 0);

    if (
      ingCount === 0 ||
      lineCount === 0 ||
      recCount < MASTER_RECIPES.length ||
      veggiewaySeeded === 0 ||
      mismatchedNames > 0
    ) {
      await execute(`DELETE FROM dim_ingredients`);
      await execute(`DELETE FROM fact_recipe_ingredients`);
      await execute(`DELETE FROM dim_recipes`);

      const recipeValuesSql = MASTER_RECIPES.map(
        (r) =>
          `('${sqlEscape(r.recipe_id)}', '${sqlEscape(r.brand)}', '${sqlEscape(
            r.item_name
          )}', '${sqlEscape(r.canonical_name)}', '${sqlEscape(r.category)}', '${sqlEscape(
            r.bom_summary
          )}', ${r.raw_food_cost}, ${r.packaging_dine_in}, ${r.packaging_delivery}, ${
            r.target_food_cost_pct
          }, ${r.is_hero_bom})`
      ).join(',\n');

      await execute(`
        INSERT INTO dim_recipes (
          recipe_id, brand, item_name, canonical_name, category,
          bom_summary, raw_food_cost, packaging_dine_in, packaging_delivery,
          target_food_cost_pct, is_hero_bom
        ) VALUES
        ${recipeValuesSql};
      `);

      const nowIso = new Date().toISOString();
      const valuesSql = MASTER_INGREDIENTS_SEED.map(
        (ing) =>
          `('${sqlEscape(ing.ingredient_id)}', '${sqlEscape(ing.ingredient_name)}', '${sqlEscape(
            ing.category
          )}', '${sqlEscape(ing.supplier_name)}', '${sqlEscape(ing.purchase_unit_label)}', ${
            ing.purchase_qty
          }, '${sqlEscape(ing.base_unit)}', ${ing.purchase_price}, ${
            ing.previous_price ?? ing.purchase_price
          }, ${ing.yield_pct}, '${nowIso}')`
      ).join(',\n');

      await execute(`
        INSERT INTO dim_ingredients (
          ingredient_id, ingredient_name, category, supplier_name,
          purchase_unit_label, purchase_qty, base_unit, purchase_price, previous_price, yield_pct, updated_at
        ) VALUES
        ${valuesSql};
      `);

      const lineValuesSql = RECIPE_INGREDIENT_LINES_SEED.map(
        (ln) =>
          `('${sqlEscape(ln.line_id)}', '${sqlEscape(ln.recipe_id)}', '${sqlEscape(
            ln.ingredient_id
          )}', '${sqlEscape(ln.component_role)}', ${ln.qty_per_serving}, '${sqlEscape(
            ln.prep_notes
          )}')`
      ).join(',\n');

      await execute(`
        INSERT INTO fact_recipe_ingredients (
          line_id, recipe_id, ingredient_id, component_role, qty_per_serving, prep_notes
        ) VALUES
        ${lineValuesSql};
      `);
    }

    globalForRecipesCogs.__fnbRecipesCogsEnsured = true;
  })();

  globalForRecipesCogs.__fnbRecipesCogsEnsuringPromise = initPromise;
  try {
    await initPromise;
  } finally {
    globalForRecipesCogs.__fnbRecipesCogsEnsuringPromise = null;
  }
}

export async function resetRecipesCogsToFactorySeed(): Promise<{
  ingredientsReset: number;
  linesReset: number;
}> {
  await ensureRecipesCogsTables();

  await execute(`DELETE FROM dim_ingredients`);
  await execute(`DELETE FROM fact_recipe_ingredients`);
  await execute(`DELETE FROM dim_recipes`);
  globalForRecipesCogs.__fnbRecipesCogsEnsured = false;

  await ensureRecipesCogsTables();
  const { syncDimRecipesFromIngredientLines } = await import('./mutations');
  await syncDimRecipesFromIngredientLines();

  return {
    ingredientsReset: MASTER_INGREDIENTS_SEED.length,
    linesReset: RECIPE_INGREDIENT_LINES_SEED.length,
  };
}
