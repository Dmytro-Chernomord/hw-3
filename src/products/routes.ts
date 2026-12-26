import { eq } from "drizzle-orm";
import { Router } from "express";
import { requireAdmin } from "../auth/require-admin.ts";
import type { Database } from "../db/database.ts";
import { products } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import {
  checkField,
  jsonBody,
  nullableNumberField,
  stringField,
  validationError,
} from "../request-body.ts";
import {
  nameProblem,
  normalizeSku,
  quantityProblem,
  skuProblem,
  toProductResponse,
  toThousandths,
} from "./product.ts";

const units = products.unit.enumValues;

export function productRoutes(db: Database, now: () => Date): Router {
  const router = Router();

  router.get("/products", (_req, res) => {
    const all = db.select().from(products).orderBy(products.id).all();
    res.json({ products: all.map(toProductResponse) });
  });

  router.get("/products/:id", (req, res) => {
    const id = productId(req.params.id);
    const product = db.select().from(products).where(eq(products.id, id)).get();
    if (!product) throw productNotFound();
    res.json({ product: toProductResponse(product) });
  });

  router.post("/products", requireAdmin, jsonBody, (req, res) => {
    const sku = stringField(req.body, "sku");
    const name = stringField(req.body, "name").trim();
    const unitName = stringField(req.body, "unit");
    const unit = units.find((unit) => unit === unitName);
    const minimumStock = nullableNumberField(req.body, "minimumStock");
    checkField("sku", skuProblem(sku));
    checkField("name", nameProblem(name));
    if (!unit) {
      throw validationError(`unit must be one of: ${units.join(", ")}`);
    }
    if (minimumStock !== null) {
      checkField("minimumStock", quantityProblem(minimumStock, unit));
    }

    const [product] = db
      .insert(products)
      .values({
        sku: normalizeSku(sku),
        name,
        unit,
        minimumStock:
          minimumStock === null ? null : toThousandths(minimumStock),
        createdAt: now(),
      })
      .onConflictDoNothing({ target: products.sku })
      .returning()
      .all();
    if (!product) {
      throw new ApiError(409, "SKU_TAKEN", "SKU is already taken");
    }
    res.status(201).json({ product: toProductResponse(product) });
  });

  return router;
}

/** Reads an id from the path. No product can have an id in another form. */
function productId(param: string): number {
  if (!/^[1-9][0-9]*$/.test(param)) throw productNotFound();
  return Number(param);
}

function productNotFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Product not found");
}
