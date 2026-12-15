export type IngredientCategory =
  | 'Coffee & Tea'
  | 'Dairy & Plant Milk'
  | 'Plant Proteins & Eggs'
  | 'Grains, Bread & Pasta'
  | 'Produce & Fungi'
  | 'Sauces, Oils & Sweeteners'
  | 'Packaging (Dine-In)'
  | 'Packaging (Delivery)';

export type BaseUnit = 'g' | 'ml' | 'pcs';

export type ComponentRole = 'food' | 'packaging_dine_in' | 'packaging_delivery';

export interface MasterIngredientSeed {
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
}

export interface RecipeIngredientLineSeed {
  line_id: string;
  recipe_id: string;
  ingredient_id: string;
  component_role: ComponentRole;
  qty_per_serving: number;
  prep_notes: string;
}

export type RecipeAuditStatus = 'verified_sheet' | 'flagged_fixed' | 'shared_card';

export interface MasterIngredientRecord extends MasterIngredientSeed {
  updated_at: string;
  previous_price: number;
  price_variance_rp: number;
  price_variance_pct: number;
  monthly_variance_impact_rp: number;
  is_volatile: boolean;
  is_price_spiked: boolean;
  is_price_dropped: boolean;
  effective_unit_cost: number; // Rp per base_unit after yield_pct
  cost_per_100_units: number; // Rp per 100g / 100ml / 1 pcs
  recipes_using_count: number;
  recipe_names: string[];
  monthly_units_consumed: number; // in base_unit (g, ml, pcs) based on POS sales
  monthly_theoretical_spend: number; // in Rp based on POS sales
}

export interface RecipeBomLineDetail {
  line_id: string;
  recipe_id: string;
  ingredient_id: string;
  ingredient_name: string;
  category: IngredientCategory;
  supplier_name: string;
  base_unit: BaseUnit;
  component_role: ComponentRole;
  qty_per_serving: number;
  effective_unit_cost: number;
  line_cost: number;
  share_of_food_cost_pct: number;
  prep_notes: string;
  is_price_spiked?: boolean;
  price_variance_pct?: number;
}

export interface RecipeCogsDetailRecord {
  recipe_id: string;
  brand: string;
  item_name: string;
  canonical_name: string;
  category: string;
  kitchen_recipe_card: string;
  audit_status: RecipeAuditStatus;
  audit_note: string;
  bom_summary: string;
  raw_food_cost: number;
  packaging_dine_in: number;
  packaging_delivery: number;
  target_food_cost_pct: number;
  is_hero_bom: boolean;
  has_itemized_lines: boolean;
  calculated_food_cost: number;
  calculated_pkg_dine_in: number;
  calculated_pkg_delivery: number;
  units_sold: number;
  gross_revenue: number;
  avg_selling_price: number;
  dine_in_total_cogs: number;
  delivery_total_cogs: number;
  dine_in_cogs_pct: number;
  delivery_cogs_pct: number;
  blended_cogs_per_unit: number;
  blended_cogs_pct: number;
  gross_margin_per_unit: number;
  total_theoretical_cogs: number;
  total_gross_profit: number;
  variance_vs_target_pct: number;
  margin_status: 'healthy' | 'watch' | 'critical';
  has_price_spike?: boolean;
  spiked_ingredients_count?: number;
  lines: RecipeBomLineDetail[];
}

export interface RecipesCogsDashboardData {
  summary: {
    totalActiveRecipes: number;
    itemizedRecipesCount: number;
    totalMasterIngredients: number;
    totalUnitsSoldMapped: number;
    totalRevenueMapped: number;
    totalTheoreticalFoodSpend: number;
    totalTheoreticalPackagingSpend: number;
    totalTheoreticalCogs: number;
    weightedFoodCostPct: number;
    weightedPackagingCostPct: number;
    weightedTotalCogsPct: number;
    healthyRecipesCount: number;
    watchlistRecipesCount: number;
    criticalRecipesCount: number;
    priceSpikeCount: number;
    priceDropCount: number;
    netMonthlyInflationImpactRp: number;
    volatileIngredientsCount: number;
  };
  ingredients: MasterIngredientRecord[];
  recipes: RecipeCogsDetailRecord[];
  categorySpendBreakdown: Array<{
    category: string;
    ingredientCount: number;
    monthlySpend: number;
    shareOfSpendPct: number;
  }>;
  brandCogsComparison: Array<{
    brand: string;
    recipeCount: number;
    revenue: number;
    foodSpend: number;
    packagingSpend: number;
    totalCogs: number;
    cogsPct: number;
    targetPct: number;
  }>;
}

export interface UpsertMasterIngredientInput {
  ingredient_id?: string | null;
  ingredient_name: string;
  category: IngredientCategory;
  supplier_name: string;
  purchase_unit_label: string;
  purchase_qty: number;
  base_unit: BaseUnit;
  purchase_price: number;
  yield_pct: number;
}

export interface SaveRecipeLinesInput {
  recipe_id: string;
  target_food_cost_pct?: number;
  lines: Array<{
    ingredient_id: string;
    component_role: ComponentRole;
    qty_per_serving: number;
    prep_notes?: string;
  }>;
}

export interface QuickPriceUpdateItem {
  ingredient_id: string;
  purchase_price: number;
}
