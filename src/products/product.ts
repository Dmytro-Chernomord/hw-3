import type { products } from "../db/schema.ts";

export type Product = typeof products.$inferSelect;
export type Unit = Product["unit"];

const maxQuantity = 1_000_000;

/** Returns the rule that the SKU breaks, if any. */
export function skuProblem(sku: string): string | undefined {
  return /^[A-Za-z0-9._/-]{1,64}$/.test(sku)
    ? undefined
    : "must have 1 to 64 characters: Latin letters, digits, '.', '_', '-' or '/'";
}

/** The form in which SKUs are stored and compared. */
export function normalizeSku(sku: string): string {
  return sku.toUpperCase();
}

/** Returns the rule that the trimmed name breaks, if any. */
export function nameProblem(name: string): string | undefined {
  const { length } = [...name];
  return length >= 1 && length <= 200
    ? undefined
    : "must have 1 to 200 characters";
}

/** Returns the rule that the quantity breaks, if any. */
export function quantityProblem(
  quantity: number,
  unit: Unit,
): string | undefined {
  if (!(quantity > 0 && quantity <= maxQuantity)) {
    return `must be greater than 0 and at most ${maxQuantity}`;
  }
  return precisionProblem(quantity, unit);
}

/** Returns the rule that the signed quantity of a correction breaks, if any. */
export function correctionQuantityProblem(
  quantity: number,
  unit: Unit,
): string | undefined {
  if (quantity === 0 || Math.abs(quantity) > maxQuantity) {
    return `must be between -${maxQuantity} and ${maxQuantity}, and not 0`;
  }
  return precisionProblem(quantity, unit);
}

function precisionProblem(quantity: number, unit: Unit): string | undefined {
  if (unit === "pcs") {
    return Number.isInteger(quantity)
      ? undefined
      : "must be a whole number for pcs";
  }
  // Exact: a number with up to three decimal places survives the round trip.
  return fromThousandths(toThousandths(quantity)) === quantity
    ? undefined
    : `must have at most three decimal places for ${unit}`;
}

/** Quantities are stored as whole thousandths, so that they add up exactly. */
export function toThousandths(quantity: number): number {
  return Math.round(quantity * 1000);
}

export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}

/** The product as the API shows it. */
export function toProductResponse(product: Product & { stock: number }) {
  const { id, sku, name, unit, stock, minimumStock } = product;
  return {
    id,
    sku,
    name,
    unit,
    stock: fromThousandths(stock),
    minimumStock: minimumStock === null ? null : fromThousandths(minimumStock),
    needsReorder: minimumStock !== null && stock < minimumStock,
  };
}
