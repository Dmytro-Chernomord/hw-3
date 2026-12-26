import { and, desc, eq, getTableColumns, lt, type SQL, sql } from "drizzle-orm";
import { type Request, type RequestHandler, Router } from "express";
import { requireAdmin } from "../auth/require-admin.ts";
import type { Database } from "../db/database.ts";
import { employees, movements, products } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import {
  checkField,
  hasField,
  jsonBody,
  nullableNumberField,
  nullableStringField,
  numberField,
  stringField,
  validationError,
} from "../request-body.ts";
import {
  type MovementType,
  noteProblem,
  toMovementResponse,
} from "./movement.ts";
import {
  correctionQuantityProblem,
  fromThousandths,
  nameProblem,
  normalizeSku,
  quantityProblem,
  skuProblem,
  toProductResponse,
  toThousandths,
  type Unit,
} from "./product.ts";

const units = products.unit.enumValues;

const changeableFields = ["sku", "name", "unit", "minimumStock"];

/** How many movements one response has by default and at most. */
const defaultPageSize = 50;
const maxPageSize = 200;

/** Express does not infer the path parameters when middleware is in between. */
type Params = { id: string };

export function productRoutes(db: Database, now: () => Date): Router {
  const router = Router();

  router.get("/products", (_req, res) => {
    const all = selectProducts(db).all();
    res.json({ products: all.map(toProductResponse) });
  });

  router.get("/products/:id", (req, res) => {
    const product = findProduct(db, productId(req.params.id));
    res.json({ product: toProductResponse(product) });
  });

  router.post("/products", requireAdmin, jsonBody, (req, res) => {
    const sku = skuField(req.body);
    const name = nameField(req.body);
    const unit = unitField(req.body);
    const minimumStock = minimumStockField(req.body, unit);

    const [product] = db
      .insert(products)
      .values({ sku, name, unit, minimumStock, createdAt: now() })
      .onConflictDoNothing({ target: products.sku })
      .returning()
      .all();
    if (!product) throw skuTaken();
    // A new product has no movements.
    res
      .status(201)
      .json({ product: toProductResponse({ ...product, stock: 0 }) });
  });

  router.patch<Params>("/products/:id", requireAdmin, jsonBody, (req, res) => {
    const id = productId(req.params.id);

    const product = db.transaction((tx) => {
      const current = findProduct(tx, id);
      if (!changeableFields.some((name) => hasField(req.body, name))) {
        throw validationError(
          `at least one field is required: ${changeableFields.join(", ")}`,
        );
      }
      const unit = hasField(req.body, "unit")
        ? unitField(req.body)
        : current.unit;
      if (unit !== current.unit && hasMovements(tx, id)) {
        throw new ApiError(
          409,
          "UNIT_LOCKED",
          "The unit of a product with movements cannot change",
        );
      }
      const changes = {
        sku: hasField(req.body, "sku") ? skuField(req.body) : current.sku,
        name: hasField(req.body, "name") ? nameField(req.body) : current.name,
        unit,
        minimumStock: hasField(req.body, "minimumStock")
          ? minimumStockField(req.body, unit)
          : current.minimumStock,
      };
      // The current minimum stock may not fit a new unit.
      if (changes.minimumStock !== null) {
        checkField(
          "minimumStock",
          quantityProblem(fromThousandths(changes.minimumStock), unit),
        );
      }
      const skuOwner = tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.sku, changes.sku))
        .get();
      if (skuOwner && skuOwner.id !== id) throw skuTaken();
      tx.update(products).set(changes).where(eq(products.id, id)).run();
      return { ...current, ...changes };
    });
    res.json({ product: toProductResponse(product) });
  });

  router.delete<Params>("/products/:id", requireAdmin, (req, res) => {
    const id = productId(req.params.id);

    db.transaction((tx) => {
      findProduct(tx, id);
      if (hasMovements(tx, id)) {
        throw new ApiError(
          409,
          "PRODUCT_HAS_MOVEMENTS",
          "A product with movements cannot be deleted",
        );
      }
      tx.delete(products).where(eq(products.id, id)).run();
    });
    res.status(204).end();
  });

  router.post("/products/:id/receipts", jsonBody, recordMovement("receipt"));
  router.post("/products/:id/issues", jsonBody, recordMovement("issue"));
  router.post(
    "/products/:id/corrections",
    requireAdmin,
    jsonBody,
    recordMovement("correction"),
  );

  function recordMovement(type: MovementType): RequestHandler<Params> {
    return (req, res) => {
      const id = productId(req.params.id);
      const { employee } = res.locals;

      const result = db.transaction((tx) => {
        const product = findProduct(tx, id);
        const quantity = numberField(req.body, "quantity");
        const noteField =
          type === "correction" ? stringField : nullableStringField;
        const note = noteField(req.body, "note")?.trim() || null;
        checkField(
          "quantity",
          type === "correction"
            ? correctionQuantityProblem(quantity, product.unit)
            : quantityProblem(quantity, product.unit),
        );
        if (note !== null) {
          checkField("note", noteProblem(note));
        } else if (type === "correction") {
          throw validationError("note must not be empty");
        }

        const change = toThousandths(type === "issue" ? -quantity : quantity);
        const stock = product.stock + change;
        if (stock < 0) {
          throw new ApiError(
            409,
            "INSUFFICIENT_STOCK",
            "Stock cannot become negative",
          );
        }
        const movement = tx
          .insert(movements)
          .values({
            productId: id,
            type,
            quantity: change,
            note,
            recordedById: employee.id,
            recordedAt: now(),
          })
          .returning()
          .get();
        return { movement, stock };
      });
      res.status(201).json({
        movement: toMovementResponse(result.movement, employee),
        stock: fromThousandths(result.stock),
      });
    };
  }

  router.get("/products/:id/movements", (req, res) => {
    const { id } = findProduct(db, productId(req.params.id));
    const limit = positiveIntegerQuery(req.query, "limit") ?? defaultPageSize;
    const before = positiveIntegerQuery(req.query, "before");
    if (limit > maxPageSize) {
      throw validationError(`limit must be at most ${maxPageSize}`);
    }

    // One more than the page needs, to know whether another page follows.
    const rows = db
      .select({ movement: movements, recordedBy: employees })
      .from(movements)
      .innerJoin(employees, eq(movements.recordedById, employees.id))
      .where(
        and(
          eq(movements.productId, id),
          before === undefined ? undefined : lt(movements.id, before),
        ),
      )
      .orderBy(desc(movements.id))
      .limit(limit + 1)
      .all();
    const page = rows.slice(0, limit);
    res.json({
      movements: page.map(({ movement, recordedBy }) =>
        toMovementResponse(movement, recordedBy),
      ),
      nextBefore:
        rows.length > limit ? (page.at(-1)?.movement.id ?? null) : null,
    });
  });

  return router;
}

/** Selects products together with their stock, in thousandths of the unit. */
function selectProducts(db: Pick<Database, "select">, filter?: SQL) {
  return db
    .select({
      ...getTableColumns(products),
      stock: sql<number>`coalesce(sum(${movements.quantity}), 0)`,
    })
    .from(products)
    .leftJoin(movements, eq(movements.productId, products.id))
    .where(filter)
    .groupBy(products.id)
    .orderBy(products.id);
}

function findProduct(db: Pick<Database, "select">, id: number) {
  const product = selectProducts(db, eq(products.id, id)).get();
  if (!product) throw productNotFound();
  return product;
}

function hasMovements(db: Pick<Database, "select">, id: number): boolean {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, id))
    .limit(1)
    .get();
  return movement !== undefined;
}

/** Reads the SKU from the body, in the form in which it is stored. */
function skuField(body: unknown): string {
  const sku = stringField(body, "sku");
  checkField("sku", skuProblem(sku));
  return normalizeSku(sku);
}

/** Reads the name from the body, trimmed. */
function nameField(body: unknown): string {
  const name = stringField(body, "name").trim();
  checkField("name", nameProblem(name));
  return name;
}

function unitField(body: unknown): Unit {
  const name = stringField(body, "unit");
  const unit = units.find((unit) => unit === name);
  if (!unit) {
    throw validationError(`unit must be one of: ${units.join(", ")}`);
  }
  return unit;
}

/** Reads the minimum stock from the body, in thousandths of the unit. */
function minimumStockField(body: unknown, unit: Unit): number | null {
  const minimumStock = nullableNumberField(body, "minimumStock");
  if (minimumStock === null) return null;
  checkField("minimumStock", quantityProblem(minimumStock, unit));
  return toThousandths(minimumStock);
}

/** Reads an optional whole number above 0 from the query string. */
function positiveIntegerQuery(
  query: Request["query"],
  name: string,
): number | undefined {
  const value = query[name];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    throw validationError(`${name} must be a whole number greater than 0`);
  }
  return Number(value);
}

/** Reads an id from the path. No product can have an id in another form. */
function productId(param: string): number {
  if (!/^[1-9][0-9]*$/.test(param)) throw productNotFound();
  return Number(param);
}

function skuTaken(): ApiError {
  return new ApiError(409, "SKU_TAKEN", "SKU is already taken");
}

function productNotFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Product not found");
}
