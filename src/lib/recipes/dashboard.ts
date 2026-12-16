import { runQuery } from '@/db/pg-client';
import { KITCHEN_RECIPE_CARD_MAP } from './seed-data';
import { computeEffectiveUnitCost, ensureRecipesCogsTables, sqlEscape } from './schema';
import type {
  BaseUnit,
  ComponentRole,
  IngredientCategory,
  MasterIngredientRecord,
  RecipeAuditStatus,
  RecipeBomLineDetail,
  RecipeCogsDetailRecord,
  RecipesCogsDashboardData,
} from './types';

const query = runQuery;

/**
 * Fetches the complete Recipe & Ingredient COGS Intelligence dataset.
 */
export async function getRecipesCogsDashboardData(
  brandFilter?: string
): Promise<RecipesCogsDashboardData> {
  await ensureRecipesCogsTables();

  const normalizedBrand =
    brandFilter && brandFilter !== 'all' ? sqlEscape(brandFilter.trim()) : null;

  const [rawIngredients, rawRecipes, rawLines] = await Promise.all([
    // 1. Fetch all master ingredients
    query<{
      ingredient_id: string;
      ingredient_name: string;
      category: IngredientCategory;
      supplier_name: string;
      purchase_unit_label: string;
      purchase_qty: number;
      base_unit: BaseUnit;
      purchase_price: number;
      previous_price?: number;
      yield_pct: number;
      updated_at: string;
    }>(`
      SELECT
        ingredient_id,
        ingredient_name,
        category,
        supplier_name,
        purchase_unit_label,
        purchase_qty,
        base_unit,
        purchase_price,
        COALESCE(previous_price, purchase_price) AS previous_price,
        yield_pct,
        updated_at
      FROM dim_ingredients
      ORDER BY category ASC, ingredient_name ASC
    `),

    // 2. Fetch all recipes + their realized POS volume and revenue
    query<{
      recipe_id: string;
      brand: string;
      item_name: string;
      canonical_name: string;
      category: string;
      bom_summary: string;
      raw_food_cost: number;
      packaging_dine_in: number;
      packaging_delivery: number;
      target_food_cost_pct: number;
      is_hero_bom: boolean;
      units_sold: number;
      gross_revenue: number;
      avg_price: number;
    }>(`
      WITH sku_sales AS (
        SELECT
          foi.brand,
          LOWER(TRIM(foi.item_name)) AS item_key,
          CAST(SUM(COALESCE(foi.item_qty, 1)) AS DOUBLE PRECISION) AS units_sold,
          CAST(
            COALESCE(
              SUM(COALESCE(foi.item_qty, 1)) * ROUND(AVG(NULLIF(foi.item_price, 0)), 0),
              SUM(COALESCE(foi.item_qty, 1) * COALESCE(foi.item_price, 0))
            ) AS DOUBLE PRECISION
          ) AS gross_revenue,
          CAST(ROUND(AVG(NULLIF(foi.item_price, 0)), 0) AS DOUBLE PRECISION) AS avg_price
        FROM fact_order_items foi
        WHERE foi.status != 'CANCELLED'
        GROUP BY 1, 2
      )
      SELECT
        r.recipe_id,
        r.brand,
        r.item_name,
        r.canonical_name,
        r.category,
        r.bom_summary,
        r.raw_food_cost,
        r.packaging_dine_in,
        r.packaging_delivery,
        r.target_food_cost_pct,
        r.is_hero_bom,
        COALESCE(s.units_sold, 0) AS units_sold,
        COALESCE(s.gross_revenue, 0) AS gross_revenue,
        CASE
          WHEN COALESCE(s.avg_price, 0) > 0 THEN s.avg_price
          WHEN r.category ILIKE '%Coffee%' OR r.category ILIKE '%Tea%' OR r.category ILIKE '%Matcha%' THEN 35000
          ELSE 55000
        END AS avg_price
      FROM dim_recipes r
      LEFT JOIN sku_sales s
        ON LOWER(r.brand) = LOWER(s.brand)
       AND LOWER(TRIM(r.item_name)) = s.item_key
      ${normalizedBrand ? `WHERE LOWER(r.brand) = LOWER('${normalizedBrand}')` : ''}
      ORDER BY COALESCE(s.gross_revenue, 0) DESC, r.is_hero_bom DESC, r.canonical_name ASC
    `),

    // 3. Fetch all recipe ingredient lines
    query<{
      line_id: string;
      recipe_id: string;
      ingredient_id: string;
      component_role: ComponentRole;
      qty_per_serving: number;
      prep_notes: string;
    }>(`
      SELECT
        line_id,
        recipe_id,
        ingredient_id,
        component_role,
        qty_per_serving,
        prep_notes
      FROM fact_recipe_ingredients
      ORDER BY line_id ASC
    `),
  ]);

  // Map ingredients by ID
  const ingredientMap = new Map<string, MasterIngredientRecord>();
  for (const ing of rawIngredients) {
    const effCost = computeEffectiveUnitCost(
      Number(ing.purchase_price),
      Number(ing.purchase_qty),
      Number(ing.yield_pct)
    );
    const currPrice = Number(ing.purchase_price);
    const prevPrice = Number(ing.previous_price) > 0 ? Number(ing.previous_price) : currPrice;
    const priceVarianceRp = currPrice - prevPrice;
    const priceVariancePct = prevPrice > 0 ? Number(((priceVarianceRp / prevPrice) * 100).toFixed(1)) : 0;
    const isVolatile = [
      'Coffee & Tea',
      'Dairy & Plant Milk',
      'Plant Proteins & Eggs',
      'Produce & Fungi',
      'Sauces, Oils & Sweeteners',
    ].includes(ing.category);
    const isPriceSpiked = priceVariancePct >= 5;
    const isPriceDropped = priceVariancePct <= -5;

    ingredientMap.set(ing.ingredient_id, {
      ...ing,
      previous_price: prevPrice,
      price_variance_rp: priceVarianceRp,
      price_variance_pct: priceVariancePct,
      monthly_variance_impact_rp: 0,
      is_volatile: isVolatile,
      is_price_spiked: isPriceSpiked,
      is_price_dropped: isPriceDropped,
      purchase_qty: Number(ing.purchase_qty),
      purchase_price: currPrice,
      yield_pct: Number(ing.yield_pct),
      effective_unit_cost: effCost,
      cost_per_100_units: ing.base_unit === 'pcs' ? effCost : effCost * 100,
      recipes_using_count: 0,
      recipe_names: [],
      monthly_units_consumed: 0,
      monthly_theoretical_spend: 0,
    });
  }

  // Group lines by recipe_id
  const linesByRecipe = new Map<string, typeof rawLines>();
  for (const ln of rawLines) {
    const list = linesByRecipe.get(ln.recipe_id) || [];
    list.push(ln);
    linesByRecipe.set(ln.recipe_id, list);
  }

  let totalUnitsSoldMapped = 0;
  let totalRevenueMapped = 0;
  let totalTheoreticalFoodSpend = 0;
  let totalTheoreticalPackagingSpend = 0;
  let itemizedRecipesCount = 0;
  let healthyRecipesCount = 0;
  let watchlistRecipesCount = 0;
  let criticalRecipesCount = 0;

  const brandAggMap = new Map<
    string,
    {
      recipeCount: number;
      revenue: number;
      foodSpend: number;
      packagingSpend: number;
      targetWeightedSum: number;
    }
  >();

  // Delivery vs Dine-In channel blend (approx 62% delivery / 38% dine-in across cloud-kitchen + cafe concepts)
  const DELIVERY_SHARE = 0.62;
  const DINE_IN_SHARE = 0.38;

  const detailedRecipes: RecipeCogsDetailRecord[] = rawRecipes.map((rec) => {
    const recLinesRaw = linesByRecipe.get(rec.recipe_id) || [];
    const hasItemizedLines = recLinesRaw.length > 0;
    if (hasItemizedLines) itemizedRecipesCount += 1;

    let calcFood = 0;
    let calcPkgDi = 0;
    let calcPkgDel = 0;

    const unitsSold = Number(rec.units_sold || 0);
    const grossRev = Number(rec.gross_revenue || 0);
    const avgSellingPrice = Math.round(Number(rec.avg_price || 45000));

    const tempLines: RecipeBomLineDetail[] = recLinesRaw.map((ln) => {
      const ing = ingredientMap.get(ln.ingredient_id);
      const effUnitCost = ing ? ing.effective_unit_cost : 0;
      const qty = Number(ln.qty_per_serving || 0);
      const lineCost = qty * effUnitCost;

      if (ln.component_role === 'food') {
        calcFood += lineCost;
      } else if (ln.component_role === 'packaging_dine_in') {
        calcPkgDi += lineCost;
      } else if (ln.component_role === 'packaging_delivery') {
        calcPkgDel += lineCost;
      }

      // Accumulate ingredient usage & theoretical spend if this recipe is in scope
      if (ing) {
        if (!ing.recipe_names.includes(rec.canonical_name)) {
          ing.recipe_names.push(rec.canonical_name);
          ing.recipes_using_count = ing.recipe_names.length;
        }
        const channelWeight =
          ln.component_role === 'packaging_dine_in'
            ? DINE_IN_SHARE
            : ln.component_role === 'packaging_delivery'
            ? DELIVERY_SHARE
            : 1;
        const unitsConsumed = unitsSold * qty * channelWeight;
        ing.monthly_units_consumed += unitsConsumed;
        ing.monthly_theoretical_spend += unitsConsumed * effUnitCost;
      }

      return {
        line_id: ln.line_id,
        recipe_id: ln.recipe_id,
        ingredient_id: ln.ingredient_id,
        ingredient_name: ing?.ingredient_name || ln.ingredient_id,
        category: ing?.category || 'Produce & Fungi',
        supplier_name: ing?.supplier_name || 'Local Supplier',
        base_unit: ing?.base_unit || 'g',
        component_role: ln.component_role,
        qty_per_serving: qty,
        effective_unit_cost: effUnitCost,
        line_cost: Math.round(lineCost),
        share_of_food_cost_pct: 0,
        prep_notes: ln.prep_notes || '',
        is_price_spiked: ing ? ing.is_price_spiked : false,
        price_variance_pct: ing ? ing.price_variance_pct : 0,
      };
    });

    const spikedLinesCount = tempLines.filter((l) => l.is_price_spiked).length;
    const hasPriceSpike = spikedLinesCount > 0;

    const rawFoodCost = hasItemizedLines
      ? Math.round(calcFood)
      : Math.round(Number(rec.raw_food_cost || 0));
    const pkgDineIn = hasItemizedLines
      ? Math.round(calcPkgDi)
      : Math.round(Number(rec.packaging_dine_in || 0));
    const pkgDelivery = hasItemizedLines
      ? Math.round(calcPkgDel)
      : Math.round(Number(rec.packaging_delivery || 0));

    // Populate share_of_food_cost_pct
    for (const l of tempLines) {
      if (l.component_role === 'food' && rawFoodCost > 0) {
        l.share_of_food_cost_pct = Number(((l.line_cost / rawFoodCost) * 100).toFixed(1));
      }
    }

    const dineInTotalCogs = rawFoodCost + pkgDineIn;
    const deliveryTotalCogs = rawFoodCost + pkgDelivery;
    const blendedPkgPerUnit = Math.round(pkgDineIn * DINE_IN_SHARE + pkgDelivery * DELIVERY_SHARE);
    const blendedCogsPerUnit = rawFoodCost + blendedPkgPerUnit;

    const rawFoodCostPct =
      avgSellingPrice > 0 ? Number(((rawFoodCost / avgSellingPrice) * 100).toFixed(1)) : 0;
    const dineInCogsPct =
      avgSellingPrice > 0 ? Number(((dineInTotalCogs / avgSellingPrice) * 100).toFixed(1)) : 0;
    const deliveryCogsPct =
      avgSellingPrice > 0 ? Number(((deliveryTotalCogs / avgSellingPrice) * 100).toFixed(1)) : 0;
    const blendedCogsPct =
      avgSellingPrice > 0 ? Number(((blendedCogsPerUnit / avgSellingPrice) * 100).toFixed(1)) : 0;

    const targetPct = Number(rec.target_food_cost_pct || 28);
    const varianceVsTargetPct = Number((rawFoodCostPct - targetPct).toFixed(1));

    let marginStatus: 'healthy' | 'watch' | 'critical' = 'healthy';
    if (varianceVsTargetPct > 6 || blendedCogsPct >= 44) {
      marginStatus = 'critical';
      criticalRecipesCount += 1;
    } else if (varianceVsTargetPct > 2 || blendedCogsPct >= 38) {
      marginStatus = 'watch';
      watchlistRecipesCount += 1;
    } else {
      healthyRecipesCount += 1;
    }

    const recipeFoodSpend = unitsSold * rawFoodCost;
    const recipePkgSpend = unitsSold * blendedPkgPerUnit;
    const totalTheoreticalCogs = recipeFoodSpend + recipePkgSpend;
    const totalGrossProfit = Math.max(0, grossRev - totalTheoreticalCogs);

    totalUnitsSoldMapped += unitsSold;
    totalRevenueMapped += grossRev;
    totalTheoreticalFoodSpend += recipeFoodSpend;
    totalTheoreticalPackagingSpend += recipePkgSpend;

    const bAgg = brandAggMap.get(rec.brand) || {
      recipeCount: 0,
      revenue: 0,
      foodSpend: 0,
      packagingSpend: 0,
      targetWeightedSum: 0,
    };
    bAgg.recipeCount += 1;
    bAgg.revenue += grossRev;
    bAgg.foodSpend += recipeFoodSpend;
    bAgg.packagingSpend += recipePkgSpend;
    bAgg.targetWeightedSum += targetPct * (grossRev > 0 ? grossRev : 1);
    brandAggMap.set(rec.brand, bAgg);

    const cardMeta = KITCHEN_RECIPE_CARD_MAP[rec.recipe_id] || {
      card: `POS Mapped: ${rec.category}`,
      status: 'shared_card' as RecipeAuditStatus,
      note: 'Mapped to Master Ingredient Catalog',
    };

    return {
      recipe_id: rec.recipe_id,
      brand: rec.brand,
      item_name: rec.item_name,
      canonical_name: rec.canonical_name,
      category: rec.category,
      kitchen_recipe_card: cardMeta.card,
      audit_status: cardMeta.status,
      audit_note: cardMeta.note,
      bom_summary: rec.bom_summary,
      raw_food_cost: rawFoodCost,
      packaging_dine_in: pkgDineIn,
      packaging_delivery: pkgDelivery,
      target_food_cost_pct: targetPct,
      is_hero_bom: Boolean(rec.is_hero_bom),
      has_itemized_lines: hasItemizedLines,
      calculated_food_cost: Math.round(calcFood),
      calculated_pkg_dine_in: Math.round(calcPkgDi),
      calculated_pkg_delivery: Math.round(calcPkgDel),
      units_sold: unitsSold,
      gross_revenue: Math.round(grossRev),
      avg_selling_price: avgSellingPrice,
      dine_in_total_cogs: dineInTotalCogs,
      delivery_total_cogs: deliveryTotalCogs,
      dine_in_cogs_pct: dineInCogsPct,
      delivery_cogs_pct: deliveryCogsPct,
      blended_cogs_per_unit: blendedCogsPerUnit,
      blended_cogs_pct: blendedCogsPct,
      gross_margin_per_unit: Math.max(0, avgSellingPrice - blendedCogsPerUnit),
      total_theoretical_cogs: Math.round(totalTheoreticalCogs),
      total_gross_profit: Math.round(totalGrossProfit),
      variance_vs_target_pct: varianceVsTargetPct,
      margin_status: marginStatus,
      has_price_spike: hasPriceSpike,
      spiked_ingredients_count: spikedLinesCount,
      lines: tempLines,
    };
  });

  const ingredientsList = Array.from(ingredientMap.values()).map((ing) => {
    const prevEffCost = computeEffectiveUnitCost(
      ing.previous_price,
      ing.purchase_qty,
      ing.yield_pct
    );
    const effDelta = ing.effective_unit_cost - prevEffCost;
    const monthlyUnits = Math.round(ing.monthly_units_consumed);
    const varianceImpact = Math.round(monthlyUnits * effDelta);

    return {
      ...ing,
      monthly_units_consumed: monthlyUnits,
      monthly_theoretical_spend: Math.round(ing.monthly_theoretical_spend),
      monthly_variance_impact_rp: varianceImpact,
    };
  });

  let priceSpikeCount = 0;
  let priceDropCount = 0;
  let netMonthlyInflationImpactRp = 0;
  let volatileIngredientsCount = 0;

  for (const ing of ingredientsList) {
    if (ing.is_volatile) volatileIngredientsCount += 1;
    if (ing.is_price_spiked) priceSpikeCount += 1;
    if (ing.is_price_dropped) priceDropCount += 1;
    netMonthlyInflationImpactRp += ing.monthly_variance_impact_rp;
  }

  // Category spend breakdown
  const catMap = new Map<string, { ingredientCount: number; monthlySpend: number }>();
  let totalIngredientTrackedSpend = 0;
  for (const ing of ingredientsList) {
    const curr = catMap.get(ing.category) || { ingredientCount: 0, monthlySpend: 0 };
    curr.ingredientCount += 1;
    curr.monthlySpend += ing.monthly_theoretical_spend;
    totalIngredientTrackedSpend += ing.monthly_theoretical_spend;
    catMap.set(ing.category, curr);
  }

  const categorySpendBreakdown = Array.from(catMap.entries())
    .map(([category, stats]) => ({
      category,
      ingredientCount: stats.ingredientCount,
      monthlySpend: Math.round(stats.monthlySpend),
      shareOfSpendPct:
        totalIngredientTrackedSpend > 0
          ? Number(((stats.monthlySpend / totalIngredientTrackedSpend) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.monthlySpend - a.monthlySpend);

  const brandCogsComparison = Array.from(brandAggMap.entries())
    .map(([brand, stats]) => {
      const totalCogs = stats.foodSpend + stats.packagingSpend;
      return {
        brand,
        recipeCount: stats.recipeCount,
        revenue: Math.round(stats.revenue),
        foodSpend: Math.round(stats.foodSpend),
        packagingSpend: Math.round(stats.packagingSpend),
        totalCogs: Math.round(totalCogs),
        cogsPct:
          stats.revenue > 0 ? Number(((totalCogs / stats.revenue) * 100).toFixed(1)) : 0,
        targetPct:
          stats.revenue > 0
            ? Number((stats.targetWeightedSum / stats.revenue).toFixed(1))
            : 30,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const totalTheoreticalCogs = totalTheoreticalFoodSpend + totalTheoreticalPackagingSpend;
  const weightedFoodCostPct =
    totalRevenueMapped > 0
      ? Number(((totalTheoreticalFoodSpend / totalRevenueMapped) * 100).toFixed(1))
      : 0;
  const weightedPackagingCostPct =
    totalRevenueMapped > 0
      ? Number(((totalTheoreticalPackagingSpend / totalRevenueMapped) * 100).toFixed(1))
      : 0;
  const weightedTotalCogsPct =
    totalRevenueMapped > 0
      ? Number(((totalTheoreticalCogs / totalRevenueMapped) * 100).toFixed(1))
      : 0;

  return {
    summary: {
      totalActiveRecipes: detailedRecipes.length,
      itemizedRecipesCount,
      totalMasterIngredients: ingredientsList.length,
      totalUnitsSoldMapped,
      totalRevenueMapped: Math.round(totalRevenueMapped),
      totalTheoreticalFoodSpend: Math.round(totalTheoreticalFoodSpend),
      totalTheoreticalPackagingSpend: Math.round(totalTheoreticalPackagingSpend),
      totalTheoreticalCogs: Math.round(totalTheoreticalCogs),
      weightedFoodCostPct,
      weightedPackagingCostPct,
      weightedTotalCogsPct,
      healthyRecipesCount,
      watchlistRecipesCount,
      criticalRecipesCount,
      priceSpikeCount,
      priceDropCount,
      netMonthlyInflationImpactRp: Math.round(netMonthlyInflationImpactRp),
      volatileIngredientsCount,
    },
    ingredients: ingredientsList,
    recipes: detailedRecipes,
    categorySpendBreakdown,
    brandCogsComparison,
  };
}
