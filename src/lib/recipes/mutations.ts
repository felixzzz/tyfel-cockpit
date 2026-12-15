import { runQuery } from '@/db/pg-client';
import { computeEffectiveUnitCost, ensureRecipesCogsTables, sqlEscape } from './schema';
import type {
  ComponentRole,
  QuickPriceUpdateItem,
  SaveRecipeLinesInput,
  UpsertMasterIngredientInput,
} from './types';

const query = runQuery;
const execute = runQuery;

/**
 * Recalculates `raw_food_cost`, `packaging_dine_in`, `packaging_delivery`, and `bom_summary`
 * in `dim_recipes` for all recipes (or a specific list of recipe_ids) that have itemized lines
 * in `fact_recipe_ingredients`.
 */
export async function syncDimRecipesFromIngredientLines(
  targetRecipeIds?: string[]
): Promise<{ updatedRecipesCount: number; affectedRecipeIds: string[] }> {
  await ensureRecipesCogsTables();

  const filterClause =
    targetRecipeIds && targetRecipeIds.length > 0
      ? `WHERE l.recipe_id IN (${targetRecipeIds.map((id) => `'${sqlEscape(id)}'`).join(', ')})`
      : '';

  const rows = await query<{
    recipe_id: string;
    ingredient_name: string;
    base_unit: string;
    component_role: ComponentRole;
    qty_per_serving: number;
    purchase_price: number;
    purchase_qty: number;
    yield_pct: number;
  }>(`
    SELECT
      l.recipe_id,
      i.ingredient_name,
      i.base_unit,
      l.component_role,
      l.qty_per_serving,
      i.purchase_price,
      i.purchase_qty,
      i.yield_pct
    FROM fact_recipe_ingredients l
    INNER JOIN dim_ingredients i
      ON l.ingredient_id = i.ingredient_id
    ${filterClause}
    ORDER BY l.recipe_id ASC, l.line_id ASC
  `);

  const byRecipe = new Map<
    string,
    {
      foodCost: number;
      pkgDi: number;
      pkgDel: number;
      summaryParts: string[];
    }
  >();

  for (const r of rows) {
    const effUnit = computeEffectiveUnitCost(
      Number(r.purchase_price),
      Number(r.purchase_qty),
      Number(r.yield_pct)
    );
    const qty = Number(r.qty_per_serving || 0);
    const lineCost = qty * effUnit;

    const curr = byRecipe.get(r.recipe_id) || {
      foodCost: 0,
      pkgDi: 0,
      pkgDel: 0,
      summaryParts: [],
    };

    if (r.component_role === 'food') {
      curr.foodCost += lineCost;
      const shortName = r.ingredient_name.split('(')[0].trim();
      const qtyStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(1);
      curr.summaryParts.push(
        `${qtyStr}${r.base_unit} ${shortName} (Rp ${Math.round(lineCost).toLocaleString()})`
      );
    } else if (r.component_role === 'packaging_dine_in') {
      curr.pkgDi += lineCost;
    } else if (r.component_role === 'packaging_delivery') {
      curr.pkgDel += lineCost;
    }

    byRecipe.set(r.recipe_id, curr);
  }

  const affectedRecipeIds: string[] = [];
  const updatePromises: Promise<unknown>[] = [];

  for (const [recipeId, calc] of byRecipe.entries()) {
    const foodRounded = Math.round(calc.foodCost);
    const diRounded = Math.round(calc.pkgDi);
    const delRounded = Math.round(calc.pkgDel);
    const summaryText =
      calc.summaryParts.join(' + ') +
      ` · Pkg DI Rp ${diRounded.toLocaleString()} / Del Rp ${delRounded.toLocaleString()}`;

    affectedRecipeIds.push(recipeId);
    updatePromises.push(
      execute(`
        UPDATE dim_recipes
        SET
          raw_food_cost = ${foodRounded},
          packaging_dine_in = ${diRounded},
          packaging_delivery = ${delRounded},
          bom_summary = '${sqlEscape(summaryText)}'
        WHERE recipe_id = '${sqlEscape(recipeId)}'
      `)
    );
  }

  await Promise.all(updatePromises);

  return {
    updatedRecipesCount: affectedRecipeIds.length,
    affectedRecipeIds,
  };
}


/**
 * Updates or creates a master ingredient in `dim_ingredients` and automatically cascades
 * the new unit cost to every recipe in `dim_recipes` that uses this ingredient.
 */
export async function upsertMasterIngredient(input: UpsertMasterIngredientInput): Promise<{
  ingredient_id: string;
  cascadedRecipesCount: number;
  affectedRecipeIds: string[];
}> {
  await ensureRecipesCogsTables();

  const ingId =
    input.ingredient_id && input.ingredient_id.trim().length > 0
      ? input.ingredient_id.trim()
      : `ING-CUST-${Date.now().toString(36).toUpperCase()}`;

  const nowIso = new Date().toISOString();
  const safePrice = Math.max(0, Number(input.purchase_price) || 0);
  const safeQty = Math.max(0.01, Number(input.purchase_qty) || 1);
  const safeYield = Math.max(10, Math.min(100, Number(input.yield_pct) || 100));

  const existingRows = await query<{ purchase_price: number; previous_price: number }>(`
    SELECT purchase_price, previous_price
    FROM dim_ingredients
    WHERE ingredient_id = '${sqlEscape(ingId)}'
  `);

  let prevPrice = safePrice;
  if (existingRows.length > 0 && typeof existingRows[0].purchase_price === 'number') {
    const oldPrice = Number(existingRows[0].purchase_price);
    prevPrice = Math.round(oldPrice) !== Math.round(safePrice) ? oldPrice : (Number(existingRows[0].previous_price) || oldPrice);
  }

  await execute(`DELETE FROM dim_ingredients WHERE ingredient_id = '${sqlEscape(ingId)}'`);
  await execute(`
    INSERT INTO dim_ingredients (
      ingredient_id, ingredient_name, category, supplier_name,
      purchase_unit_label, purchase_qty, base_unit, purchase_price, previous_price, yield_pct, updated_at
    ) VALUES (
      '${sqlEscape(ingId)}',
      '${sqlEscape(input.ingredient_name.trim())}',
      '${sqlEscape(input.category)}',
      '${sqlEscape(input.supplier_name.trim() || 'Preferred Supplier')}',
      '${sqlEscape(input.purchase_unit_label.trim() || '1 Pack')}',
      ${safeQty},
      '${sqlEscape(input.base_unit)}',
      ${safePrice},
      ${prevPrice},
      ${safeYield},
      '${nowIso}'
    )
  `);

  // Find all recipes using this ingredient and cascade update their dim_recipes COGS
  const usedInRows = await query<{ recipe_id: string }>(`
    SELECT DISTINCT recipe_id
    FROM fact_recipe_ingredients
    WHERE ingredient_id = '${sqlEscape(ingId)}'
  `);
  const recipeIds = usedInRows.map((r) => r.recipe_id);

  let cascadedRecipesCount = 0;
  if (recipeIds.length > 0) {
    const syncRes = await syncDimRecipesFromIngredientLines(recipeIds);
    cascadedRecipesCount = syncRes.updatedRecipesCount;
  }

  return {
    ingredient_id: ingId,
    cascadedRecipesCount,
    affectedRecipeIds: recipeIds,
  };
}

/**
 * Replaces the itemized ingredient lines for a recipe in `fact_recipe_ingredients`
 * and recalculates the recipe's `dim_recipes` cost columns.
 */
export async function saveRecipeIngredientLines(input: SaveRecipeLinesInput): Promise<{
  recipe_id: string;
  linesSaved: number;
}> {
  await ensureRecipesCogsTables();

  const recipeId = input.recipe_id.trim();
  await execute(`DELETE FROM fact_recipe_ingredients WHERE recipe_id = '${sqlEscape(recipeId)}'`);

  const validLines = input.lines.filter(
    (l) => l.ingredient_id && Number(l.qty_per_serving) > 0
  );

  if (validLines.length > 0) {
    const valuesSql = validLines
      .map((ln, idx) => {
        const lineId = `LINE-${recipeId}-${String(idx + 1).padStart(2, '0')}-${Date.now()
          .toString(36)
          .slice(-4)}`;
        return `('${sqlEscape(lineId)}', '${sqlEscape(recipeId)}', '${sqlEscape(
          ln.ingredient_id
        )}', '${sqlEscape(ln.component_role)}', ${Number(ln.qty_per_serving)}, '${sqlEscape(
          (ln.prep_notes || '').trim()
        )}')`;
      })
      .join(',\n');

    await execute(`
      INSERT INTO fact_recipe_ingredients (
        line_id, recipe_id, ingredient_id, component_role, qty_per_serving, prep_notes
      ) VALUES
      ${valuesSql};
    `);
  }

  if (typeof input.target_food_cost_pct === 'number' && input.target_food_cost_pct > 0) {
    await execute(`
      UPDATE dim_recipes
      SET target_food_cost_pct = ${Number(input.target_food_cost_pct)}
      WHERE recipe_id = '${sqlEscape(recipeId)}'
    `);
  }

  await syncDimRecipesFromIngredientLines([recipeId]);

  return {
    recipe_id: recipeId,
    linesSaved: validLines.length,
  };
}

/**
 * Bulk upserts an array of master ingredients and cascades price changes to all linked recipes.
 */
export async function bulkUpsertMasterIngredients(
  ingredients: UpsertMasterIngredientInput[]
): Promise<{
  ingredientsSaved: number;
  cascadedRecipesCount: number;
  affectedRecipeIds: string[];
}> {
  await ensureRecipesCogsTables();
  if (!ingredients || ingredients.length === 0) {
    return { ingredientsSaved: 0, cascadedRecipesCount: 0, affectedRecipeIds: [] };
  }

  const nowIso = new Date().toISOString();
  const affectedIngIds: string[] = [];

  const existingMap = new Map<string, { purchase_price: number; previous_price: number }>();
  const existingRows = await query<{ ingredient_id: string; purchase_price: number; previous_price: number }>(`
    SELECT ingredient_id, purchase_price, previous_price FROM dim_ingredients
  `);
  for (const r of existingRows) {
    existingMap.set(r.ingredient_id, r);
  }

  for (const ing of ingredients) {
    if (!ing.ingredient_name || ing.ingredient_name.trim().length === 0) continue;

    const ingId =
      ing.ingredient_id && ing.ingredient_id.trim().length > 0
        ? ing.ingredient_id.trim()
        : `ING-CUST-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(-3).toUpperCase()}`;

    const safePrice = Math.max(0, Number(ing.purchase_price) || 0);
    const safeQty = Math.max(0.01, Number(ing.purchase_qty) || 1);
    const safeYield = Math.max(10, Math.min(100, Number(ing.yield_pct) || 100));

    const existing = existingMap.get(ingId);
    let prevPrice = safePrice;
    if (existing) {
      const oldPrice = Number(existing.purchase_price);
      prevPrice = Math.round(oldPrice) !== Math.round(safePrice) ? oldPrice : (Number(existing.previous_price) || oldPrice);
    }

    await execute(`DELETE FROM dim_ingredients WHERE ingredient_id = '${sqlEscape(ingId)}'`);
    await execute(`
      INSERT INTO dim_ingredients (
        ingredient_id, ingredient_name, category, supplier_name,
        purchase_unit_label, purchase_qty, base_unit, purchase_price, previous_price, yield_pct, updated_at
      ) VALUES (
        '${sqlEscape(ingId)}',
        '${sqlEscape(ing.ingredient_name.trim())}',
        '${sqlEscape(ing.category)}',
        '${sqlEscape(ing.supplier_name?.trim() || 'Preferred Supplier')}',
        '${sqlEscape(ing.purchase_unit_label?.trim() || '1 Pack')}',
        ${safeQty},
        '${sqlEscape(ing.base_unit)}',
        ${safePrice},
        ${prevPrice},
        ${safeYield},
        '${nowIso}'
      )
    `);
    affectedIngIds.push(ingId);
  }

  let cascadedRecipesCount = 0;
  let affectedRecipeIds: string[] = [];

  if (affectedIngIds.length > 0) {
    const inClause = affectedIngIds.map((id) => `'${sqlEscape(id)}'`).join(', ');
    const usedInRows = await query<{ recipe_id: string }>(`
      SELECT DISTINCT recipe_id
      FROM fact_recipe_ingredients
      WHERE ingredient_id IN (${inClause})
    `);
    affectedRecipeIds = usedInRows.map((r) => r.recipe_id);
    if (affectedRecipeIds.length > 0) {
      const syncRes = await syncDimRecipesFromIngredientLines(affectedRecipeIds);
      cascadedRecipesCount = syncRes.updatedRecipesCount;
    }
  }

  return {
    ingredientsSaved: affectedIngIds.length,
    cascadedRecipesCount,
    affectedRecipeIds,
  };
}

/**
 * Bulk replaces recipe ingredient lines across multiple recipes and recalculates their COGS.
 */
export async function bulkSaveRecipeIngredientLines(
  recipes: SaveRecipeLinesInput[]
): Promise<{
  recipesSaved: number;
  totalLinesSaved: number;
  affectedRecipeIds: string[];
}> {
  await ensureRecipesCogsTables();
  if (!recipes || recipes.length === 0) {
    return { recipesSaved: 0, totalLinesSaved: 0, affectedRecipeIds: [] };
  }

  const affectedRecipeIds: string[] = [];
  let totalLinesSaved = 0;

  for (const item of recipes) {
    if (!item.recipe_id || !Array.isArray(item.lines)) continue;
    const recipeId = item.recipe_id.trim();
    affectedRecipeIds.push(recipeId);

    await execute(`DELETE FROM fact_recipe_ingredients WHERE recipe_id = '${sqlEscape(recipeId)}'`);

    const validLines = item.lines.filter(
      (l) => l.ingredient_id && Number(l.qty_per_serving) > 0
    );

    if (validLines.length > 0) {
      const valuesSql = validLines
        .map((ln, idx) => {
          const lineId = `LINE-${recipeId}-${String(idx + 1).padStart(2, '0')}-${Date.now()
            .toString(36)
            .slice(-4)}`;
          return `('${sqlEscape(lineId)}', '${sqlEscape(recipeId)}', '${sqlEscape(
            ln.ingredient_id
          )}', '${sqlEscape(ln.component_role)}', ${Number(ln.qty_per_serving)}, '${sqlEscape(
            (ln.prep_notes || '').trim()
          )}')`;
        })
        .join(',\n');

      await execute(`
        INSERT INTO fact_recipe_ingredients (
          line_id, recipe_id, ingredient_id, component_role, qty_per_serving, prep_notes
        ) VALUES
        ${valuesSql};
      `);
      totalLinesSaved += validLines.length;
    }

    if (typeof item.target_food_cost_pct === 'number' && item.target_food_cost_pct > 0) {
      await execute(`
        UPDATE dim_recipes
        SET target_food_cost_pct = ${Number(item.target_food_cost_pct)}
        WHERE recipe_id = '${sqlEscape(recipeId)}'
      `);
    }
  }

  if (affectedRecipeIds.length > 0) {
    await syncDimRecipesFromIngredientLines(affectedRecipeIds);
  }

  return {
    recipesSaved: affectedRecipeIds.length,
    totalLinesSaved,
    affectedRecipeIds,
  };
}

/**
 * Executes a full bulk sync for both ingredients and recipe BOMs.
 */
export async function bulkImportSync(payload: {
  ingredients?: UpsertMasterIngredientInput[];
  recipes?: SaveRecipeLinesInput[];
}): Promise<{
  ingredientsSaved: number;
  recipesSaved: number;
  linesSaved: number;
  totalSyncedRecipes: number;
}> {
  await ensureRecipesCogsTables();

  let ingredientsSaved = 0;
  if (payload.ingredients && payload.ingredients.length > 0) {
    const ingRes = await bulkUpsertMasterIngredients(payload.ingredients);
    ingredientsSaved = ingRes.ingredientsSaved;
  }

  let recipesSaved = 0;
  let linesSaved = 0;
  if (payload.recipes && payload.recipes.length > 0) {
    const recRes = await bulkSaveRecipeIngredientLines(payload.recipes);
    recipesSaved = recRes.recipesSaved;
    linesSaved = recRes.totalLinesSaved;
  }

  const finalSync = await syncDimRecipesFromIngredientLines();

  return {
    ingredientsSaved,
    recipesSaved,
    linesSaved,
    totalSyncedRecipes: finalSync.updatedRecipesCount,
  };
}

/**
 * Rapidly updates market purchase prices across multiple ingredients (from weekly shopping or vendor invoice)
 * and automatically cascades recalculated COGS to all linked recipes.
 */
export async function quickUpdateMarketPrices(
  updates: QuickPriceUpdateItem[]
): Promise<{
  updatedCount: number;
  cascadedRecipesCount: number;
  affectedRecipeIds: string[];
}> {
  await ensureRecipesCogsTables();
  if (!updates || updates.length === 0) {
    return { updatedCount: 0, cascadedRecipesCount: 0, affectedRecipeIds: [] };
  }

  const nowIso = new Date().toISOString();
  const validUpdates = updates.filter(
    (u) => u.ingredient_id && typeof u.purchase_price === 'number' && u.purchase_price >= 0
  );

  const affectedIngIds: string[] = [];

  for (const item of validUpdates) {
    const ingId = item.ingredient_id.trim();
    const newPrice = Math.max(0, Number(item.purchase_price));

    const currRows = await query<{ purchase_price: number; previous_price: number }>(`
      SELECT purchase_price, previous_price
      FROM dim_ingredients
      WHERE ingredient_id = '${sqlEscape(ingId)}'
    `);

    if (currRows.length > 0) {
      const oldPrice = Number(currRows[0].purchase_price);
      const prevPrice = Math.round(oldPrice) !== Math.round(newPrice) ? oldPrice : (Number(currRows[0].previous_price) || oldPrice);

      await execute(`
        UPDATE dim_ingredients
        SET
          purchase_price = ${newPrice},
          previous_price = ${prevPrice},
          updated_at = '${nowIso}'
        WHERE ingredient_id = '${sqlEscape(ingId)}'
      `);
      affectedIngIds.push(ingId);
    }
  }

  let cascadedRecipesCount = 0;
  let affectedRecipeIds: string[] = [];

  if (affectedIngIds.length > 0) {
    const inClause = affectedIngIds.map((id) => `'${sqlEscape(id)}'`).join(', ');
    const usedInRows = await query<{ recipe_id: string }>(`
      SELECT DISTINCT recipe_id
      FROM fact_recipe_ingredients
      WHERE ingredient_id IN (${inClause})
    `);
    affectedRecipeIds = usedInRows.map((r) => r.recipe_id);
    if (affectedRecipeIds.length > 0) {
      const syncRes = await syncDimRecipesFromIngredientLines(affectedRecipeIds);
      cascadedRecipesCount = syncRes.updatedRecipesCount;
    }
  }

  return {
    updatedCount: affectedIngIds.length,
    cascadedRecipesCount,
    affectedRecipeIds,
  };
}
