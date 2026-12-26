import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const olena = { username: "olena", password: "correct horse battery" };
const taras = { username: "taras", password: "another long password" };
const flour = { sku: "FLOUR", name: "Flour", unit: "kg" };

let database: ReturnType<typeof createTestDatabase>;
let app: Express;
let now: Date;
let adminCookie: string;

beforeEach(async () => {
  now = new Date("2026-12-26T10:00:00.000Z");
  database = createTestDatabase();
  app = createApp(database.db, { now: () => now });
  await createFirstAdmin(database.db, olena);
  adminCookie = await logIn(olena);
});

afterEach(() => {
  database.cleanup();
});

/** Returns the session cookie as a browser would send it back. */
async function logIn(credentials: { username: string; password: string }) {
  const response = await request(app).post("/auth/login").send(credentials);
  expect(response.status).toBe(200);
  return response.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
}

/** Adds a storekeeper and returns their id and session cookie. */
async function addStorekeeper() {
  const response = await request(app)
    .post("/employees")
    .set("Cookie", adminCookie)
    .send({ ...taras, role: "storekeeper" });
  expect(response.status).toBe(201);
  const id: number = response.body.employee.id;
  return { id, cookie: await logIn(taras) };
}

/** Adds a product and returns its id. */
async function addProduct(fields: object = {}): Promise<number> {
  const response = await request(app)
    .post("/products")
    .set("Cookie", adminCookie)
    .send({ ...flour, ...fields });
  expect(response.status).toBe(201);
  return response.body.product.id;
}

async function getProduct(id: number) {
  const response = await request(app)
    .get(`/products/${id}`)
    .set("Cookie", adminCookie);
  expect(response.status).toBe(200);
  return response.body.product;
}

async function listProducts() {
  const response = await request(app)
    .get("/products")
    .set("Cookie", adminCookie);
  expect(response.status).toBe(200);
  return response.body.products;
}

function recordReceipt(
  productId: number | string,
  body: string | object,
  cookie = adminCookie,
) {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

function recordIssue(
  productId: number | string,
  body: string | object,
  cookie = adminCookie,
) {
  return request(app)
    .post(`/products/${productId}/issues`)
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

function recordCorrection(
  productId: number | string,
  body: string | object,
  cookie = adminCookie,
) {
  return request(app)
    .post(`/products/${productId}/corrections`)
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

/** Adds a product with one receipt of the quantity and returns its id. */
async function addStockedProduct(
  quantity: number,
  fields: object = {},
): Promise<number> {
  const id = await addProduct(fields);
  expect((await recordReceipt(id, { quantity })).status).toBe(201);
  return id;
}

function getHistory(
  productId: number | string,
  query = "",
  cookie = adminCookie,
) {
  return request(app)
    .get(`/products/${productId}/movements${query}`)
    .set("Cookie", cookie);
}

/** Records receipts and returns their movements, newest first. */
async function recordReceipts(productId: number, count: number) {
  const recorded = [];
  for (let quantity = 1; quantity <= count; quantity++) {
    const response = await recordReceipt(productId, { quantity });
    expect(response.status).toBe(201);
    recorded.unshift(response.body.movement);
  }
  return recorded;
}

it("records a receipt for a storekeeper and for an admin", async () => {
  const storekeeper = await addStorekeeper();
  const admin = await request(app).get("/auth/me").set("Cookie", adminCookie);

  for (const { sku, cookie, recordedBy } of [
    {
      sku: "A",
      cookie: storekeeper.cookie,
      recordedBy: { id: storekeeper.id, username: "taras" },
    },
    {
      sku: "B",
      cookie: adminCookie,
      recordedBy: { id: admin.body.employee.id, username: "olena" },
    },
  ]) {
    const productId = await addProduct({ sku });

    const response = await recordReceipt(
      productId,
      {
        quantity: 2.5,
        note: " Invoice 17 ",
        // These have no effect.
        recordedBy: 999,
        recordedAt: "2020-01-01T00:00:00.000Z",
      },
      cookie,
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      movement: {
        id: expect.any(Number),
        type: "receipt",
        quantity: 2.5,
        note: "Invoice 17",
        recordedBy,
        recordedAt: "2026-12-26T10:00:00.000Z",
      },
      stock: 2.5,
    });
  }
});

it("adds up decimal quantities exactly and per product", async () => {
  const id = await addProduct();
  const otherId = await addProduct({ sku: "SUGAR" });
  await recordReceipt(otherId, { quantity: 7 });

  expect((await recordReceipt(id, { quantity: 0.1 })).body.stock).toBe(0.1);
  expect((await recordReceipt(id, { quantity: 0.2 })).body.stock).toBe(0.3);

  expect((await getProduct(id)).stock).toBe(0.3);
  expect((await getProduct(otherId)).stock).toBe(7);
  expect(await listProducts()).toMatchObject([
    { id, stock: 0.3 },
    { id: otherId, stock: 7 },
  ]);
});

it("marks a product for reordering only below its minimum stock", async () => {
  const id = await addProduct({ minimumStock: 0.3 });

  for (const [quantity, needsReorder] of [
    [0.299, true],
    [0.001, false],
    [0.001, false],
  ]) {
    await recordReceipt(id, { quantity });

    expect((await getProduct(id)).needsReorder).toBe(needsReorder);
    expect(await listProducts()).toMatchObject([{ needsReorder }]);
  }
});

it.each([
  ["a missing note", undefined, null],
  ["null as the note", null, null],
  ["an empty note", "", null],
  ["a blank note", " \n ", null],
  ["the longest note", "a".repeat(500), "a".repeat(500)],
  ["the longest note after trimming", ` ${"a".repeat(500)} `, "a".repeat(500)],
])("records a receipt with %s", async (_case, note, expected) => {
  const response = await recordReceipt(await addProduct(), {
    quantity: 1,
    note,
  });

  expect(response.status).toBe(201);
  expect(response.body.movement.note).toBe(expected);
});

it.each([
  ["kg", 1_000_000],
  ["kg", 0.001],
  ["l", 1.005],
  ["m", 999_999.999],
  ["pcs", 1_000_000],
  ["pcs", 1],
])("records a receipt in %s of %d", async (unit, quantity) => {
  const id = await addProduct({ unit });

  const response = await recordReceipt(id, { quantity });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({
    movement: { quantity },
    stock: quantity,
  });
});

it.each([
  ["a missing quantity", "kg", {}],
  ["null as the quantity", "kg", { quantity: null }],
  ["a quantity in a string", "kg", { quantity: "1" }],
  ["a quantity of 0", "kg", { quantity: 0 }],
  ["a negative quantity", "kg", { quantity: -1 }],
  ["a large quantity", "kg", { quantity: 1_000_000.001 }],
  ["an infinite quantity", "kg", '{"quantity":1e999}'],
  ["a fractional quantity in pcs", "pcs", { quantity: 1.5 }],
  ["a quantity in kg that is too precise", "kg", { quantity: 1.0005 }],
  ["a quantity in l that is too precise", "l", { quantity: 0.0001 }],
  ["a quantity in m that is too precise", "m", { quantity: 999_999.9999 }],
  ["a note that is not a string", "kg", { quantity: 1, note: 17 }],
  ["a long note", "kg", { quantity: 1, note: "a".repeat(501) }],
  ["malformed JSON", "kg", '{"quantity":'],
  ["null as the body", "kg", "null"],
  ["no body", "kg", ""],
])("returns 400 for a receipt with %s", async (_case, unit, body) => {
  const id = await addProduct({ unit });

  const response = await recordReceipt(id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await getHistory(id)).body.movements).toEqual([]);
  expect((await getProduct(id)).stock).toBe(0);
});

it("returns 404 for a receipt of an unknown product", async () => {
  expect(await addProduct()).toBe(1);

  for (const id of ["999999", "9".repeat(30), "abc", "1.0", "0", "-1"]) {
    const response = await recordReceipt(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  }
  expect((await getProduct(1)).stock).toBe(0);
});

it("requires a session to record a receipt", async () => {
  const id = await addProduct();

  const response = await recordReceipt(id, { quantity: 1 }, "");

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getProduct(id)).stock).toBe(0);
});

it("records an issue for a storekeeper and for an admin", async () => {
  const storekeeper = await addStorekeeper();
  const admin = await request(app).get("/auth/me").set("Cookie", adminCookie);

  for (const { sku, cookie, recordedBy } of [
    {
      sku: "A",
      cookie: storekeeper.cookie,
      recordedBy: { id: storekeeper.id, username: "taras" },
    },
    {
      sku: "B",
      cookie: adminCookie,
      recordedBy: { id: admin.body.employee.id, username: "olena" },
    },
  ]) {
    now = new Date("2026-12-26T10:00:00.000Z");
    const id = await addStockedProduct(10, { sku });
    now = new Date("2026-12-26T11:00:00.000Z");

    const response = await recordIssue(
      id,
      { quantity: 2.5, note: "Sold" },
      cookie,
    );

    const movement = {
      id: expect.any(Number),
      type: "issue",
      quantity: 2.5,
      note: "Sold",
      recordedBy,
      recordedAt: "2026-12-26T11:00:00.000Z",
    };
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ movement, stock: 7.5 });
    expect((await getProduct(id)).stock).toBe(7.5);
    expect(await listProducts()).toContainEqual(
      expect.objectContaining({ id, stock: 7.5 }),
    );
    expect((await getHistory(id)).body.movements).toEqual([
      movement,
      expect.objectContaining({ type: "receipt", quantity: 10 }),
    ]);
  }
});

it.each([
  ["kg", 10, 10.001],
  ["pcs", 10, 11],
])(
  "rejects an issue in %s of more than the stock",
  async (unit, stock, quantity) => {
    const id = await addStockedProduct(stock, { unit });
    const before = await getHistory(id);

    const response = await recordIssue(id, { quantity });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "INSUFFICIENT_STOCK", message: expect.any(String) },
    });
    expect((await getProduct(id)).stock).toBe(stock);
    expect((await getHistory(id)).body).toEqual(before.body);
  },
);

it.each([
  ["kg", 0.001],
  ["pcs", 1],
])(
  "rejects an issue in %s of a product without movements",
  async (unit, quantity) => {
    const id = await addProduct({ unit });

    const response = await recordIssue(id, { quantity });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect((await getProduct(id)).stock).toBe(0);
    expect((await getHistory(id)).body.movements).toEqual([]);
  },
);

it("accepts only one of two issues sent at once that together exceed the stock", async () => {
  const id = await addStockedProduct(10);

  const responses = await Promise.all([
    recordIssue(id, { quantity: 6 }),
    recordIssue(id, { quantity: 6 }),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect((await getProduct(id)).stock).toBe(4);
  expect((await getHistory(id)).body.movements).toHaveLength(2);
});

it.each([
  ["kg", 10, [10]],
  ["pcs", 3, [3]],
  // 0.1 + 0.2 is more than 0.3 in floating point.
  ["kg", 0.3, [0.1, 0.2]],
  // 0.7 + 0.1 is less than 0.8 in floating point.
  ["kg", 0.8, [0.7, 0.1]],
])(
  "records an issue in %s of the whole stock of %d after receipts of %j",
  async (unit, quantity, receipts) => {
    const id = await addProduct({ unit });
    for (const received of receipts) {
      await recordReceipt(id, { quantity: received });
    }

    const response = await recordIssue(id, { quantity });

    expect(response.status).toBe(201);
    expect(response.body.stock).toBe(0);
    expect((await getProduct(id)).stock).toBe(0);
  },
);

it("marks a product for reordering when an issue takes it below its minimum stock", async () => {
  const id = await addStockedProduct(10, { minimumStock: 5 });

  await recordIssue(id, { quantity: 5 });
  expect(await getProduct(id)).toMatchObject({ stock: 5, needsReorder: false });

  await recordIssue(id, { quantity: 0.001 });
  expect(await getProduct(id)).toMatchObject({
    stock: 4.999,
    needsReorder: true,
  });
});

it.each([
  ["a missing note", undefined, null],
  ["null as the note", null, null],
  ["a blank note", " \n ", null],
  ["spaces around the note", " Sold ", "Sold"],
  ["the longest note", "a".repeat(500), "a".repeat(500)],
])("records an issue with %s", async (_case, note, expected) => {
  const id = await addStockedProduct(10);

  const response = await recordIssue(id, { quantity: 1, note });

  expect(response.status).toBe(201);
  expect(response.body.movement.note).toBe(expected);
});

it.each([
  ["a missing quantity", "kg", {}],
  ["a quantity in a string", "kg", { quantity: "1" }],
  ["a quantity of 0", "kg", { quantity: 0 }],
  ["a negative quantity", "kg", { quantity: -1 }],
  ["a large quantity", "kg", { quantity: 1_000_000.001 }],
  ["a fractional quantity in pcs", "pcs", { quantity: 1.5 }],
  ["a quantity that is too precise", "kg", { quantity: 1.0005 }],
  ["a note that is not a string", "kg", { quantity: 1, note: 17 }],
  ["a long note", "kg", { quantity: 1, note: "a".repeat(501) }],
  ["malformed JSON", "kg", '{"quantity":'],
  ["no body", "kg", ""],
])("returns 400 for an issue with %s", async (_case, unit, body) => {
  const id = await addStockedProduct(10, { unit });

  const response = await recordIssue(id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await getHistory(id)).body.movements).toHaveLength(1);
  expect((await getProduct(id)).stock).toBe(10);
});

it("returns 404 for an issue of an unknown product", async () => {
  expect(await addStockedProduct(10)).toBe(1);

  for (const id of ["999999", "9".repeat(30), "abc", "1.0", "0", "-1"]) {
    const response = await recordIssue(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  }
  expect((await getProduct(1)).stock).toBe(10);
});

it("requires a session to record an issue", async () => {
  const id = await addStockedProduct(10);

  const response = await recordIssue(id, { quantity: 1 }, "");

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getProduct(id)).stock).toBe(10);
});

it("records a correction that lowers the stock and keeps the earlier movements", async () => {
  const admin = await request(app).get("/auth/me").set("Cookie", adminCookie);
  const id = await addStockedProduct(12);
  await recordIssue(id, { quantity: 2 });
  const earlier = (await getHistory(id)).body.movements;
  now = new Date("2026-12-26T11:00:00.000Z");

  const response = await recordCorrection(id, {
    quantity: -2.5,
    note: " Receipt entered twice ",
  });

  const movement = {
    id: expect.any(Number),
    type: "correction",
    quantity: -2.5,
    note: "Receipt entered twice",
    recordedBy: { id: admin.body.employee.id, username: "olena" },
    recordedAt: "2026-12-26T11:00:00.000Z",
  };
  expect(response.status).toBe(201);
  expect(response.body).toEqual({ movement, stock: 7.5 });
  expect((await getProduct(id)).stock).toBe(7.5);
  expect(await listProducts()).toMatchObject([{ id, stock: 7.5 }]);
  expect((await getHistory(id)).body.movements).toEqual([movement, ...earlier]);
});

it.each([
  ["a missing note", "kg", { quantity: -1 }],
  ["null as the note", "kg", { quantity: -1, note: null }],
  ["a note that is not a string", "kg", { quantity: -1, note: 17 }],
  ["an empty note", "kg", { quantity: -1, note: "" }],
  ["a blank note", "kg", { quantity: -1, note: " \n " }],
  ["a long note", "kg", { quantity: -1, note: "a".repeat(501) }],
  ["a missing quantity", "kg", { note: "Recount" }],
  ["a quantity in a string", "kg", { quantity: "1", note: "Recount" }],
  ["a quantity of 0", "kg", { quantity: 0, note: "Recount" }],
  ["a low quantity", "kg", { quantity: -1_000_000.001, note: "Recount" }],
  ["a large quantity", "kg", { quantity: 1_000_000.001, note: "Recount" }],
  ["an infinite quantity", "kg", '{"quantity":-1e999,"note":"Recount"}'],
  ["a fractional quantity in pcs", "pcs", { quantity: -1.5, note: "Recount" }],
  [
    "a too precise quantity in kg",
    "kg",
    { quantity: -1.0005, note: "Recount" },
  ],
  ["a too precise quantity in l", "l", { quantity: -0.0001, note: "Recount" }],
  ["a too precise quantity in m", "m", { quantity: 1.0005, note: "Recount" }],
  ["malformed JSON", "kg", '{"quantity":'],
  ["no body", "kg", ""],
])("returns 400 for a correction with %s", async (_case, unit, body) => {
  const id = await addStockedProduct(10, { unit });

  const response = await recordCorrection(id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await getHistory(id)).body.movements).toHaveLength(1);
  expect((await getProduct(id)).stock).toBe(10);
});

it.each([
  ["kg", 0.001],
  ["kg", 1_000_000],
  ["pcs", 3],
])(
  "records a correction in %s of %d for a product without movements",
  async (unit, quantity) => {
    const id = await addProduct({ unit });

    const response = await recordCorrection(id, { quantity, note: "Recount" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      movement: { type: "correction", quantity },
      stock: quantity,
    });
    expect((await getProduct(id)).stock).toBe(quantity);
  },
);

it("adds a positive correction to the stock", async () => {
  const id = await addStockedProduct(0.1);

  const response = await recordCorrection(id, {
    quantity: 0.2,
    note: "Recount",
  });

  expect(response.status).toBe(201);
  expect(response.body.stock).toBe(0.3);
  expect((await getProduct(id)).stock).toBe(0.3);
});

it.each([
  ["kg", 1_000_000, [1_000_000]],
  ["pcs", 3, [3]],
  // 0.1 + 0.2 is more than 0.3 in floating point.
  ["kg", 0.3, [0.1, 0.2]],
])(
  "records a correction in %s of minus the whole stock of %d after receipts of %j",
  async (unit, stock, receipts) => {
    const id = await addProduct({ unit });
    for (const quantity of receipts) await recordReceipt(id, { quantity });

    const response = await recordCorrection(id, {
      quantity: -stock,
      note: "Recount",
    });

    expect(response.status).toBe(201);
    expect(response.body.stock).toBe(0);
    expect((await getProduct(id)).stock).toBe(0);
  },
);

it.each([
  ["kg", 10, -10.001],
  ["pcs", 10, -11],
])(
  "rejects a correction in %s that would make the stock negative",
  async (unit, stock, quantity) => {
    const id = await addStockedProduct(stock, { unit });
    const before = await getHistory(id);

    const response = await recordCorrection(id, { quantity, note: "Recount" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "INSUFFICIENT_STOCK", message: expect.any(String) },
    });
    expect((await getProduct(id)).stock).toBe(stock);
    expect((await getHistory(id)).body).toEqual(before.body);
  },
);

it("records a correction with the longest note after trimming", async () => {
  const note = "a".repeat(500);

  const response = await recordCorrection(await addProduct(), {
    quantity: 1,
    note: ` ${note} `,
  });

  expect(response.status).toBe(201);
  expect(response.body.movement.note).toBe(note);
});

it("returns 404 for a correction of an unknown product", async () => {
  expect(await addStockedProduct(10)).toBe(1);

  for (const id of ["999999", "9".repeat(30), "abc", "1.0", "0", "-1"]) {
    const response = await recordCorrection(id, {
      quantity: 1,
      note: "Recount",
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  }
  expect((await getProduct(1)).stock).toBe(10);
});

it("requires a session to record a correction", async () => {
  const id = await addStockedProduct(10);

  const response = await recordCorrection(
    id,
    { quantity: 1, note: "Recount" },
    "",
  );

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getHistory(id)).body.movements).toHaveLength(1);
  expect((await getProduct(id)).stock).toBe(10);
});

it("does not let a storekeeper record a correction", async () => {
  const storekeeper = await addStorekeeper();
  const id = await addStockedProduct(10);

  const response = await recordCorrection(
    id,
    { quantity: -1, note: "Recount" },
    storekeeper.cookie,
  );

  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe("FORBIDDEN");
  expect((await getHistory(id)).body.movements).toHaveLength(1);
  expect((await getProduct(id)).stock).toBe(10);
});

it("returns an empty history if a product has no movements", async () => {
  await recordReceipt(await addProduct({ sku: "SUGAR" }), { quantity: 1 });

  const response = await getHistory(await addProduct());

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ movements: [], nextBefore: null });
});

it("shows the history of one product, newest first, to both roles", async () => {
  const storekeeper = await addStorekeeper();
  const id = await addProduct();
  const otherId = await addProduct({ sku: "SUGAR" });
  const first = await recordReceipt(
    id,
    { quantity: 2.5, note: "Invoice 17" },
    storekeeper.cookie,
  );
  await recordReceipt(otherId, { quantity: 7 });
  // The clock can go back, but the order is the order of recording.
  now = new Date("2026-12-26T09:00:00.000Z");
  const second = await recordReceipt(id, { quantity: 1 });

  for (const cookie of [adminCookie, storekeeper.cookie]) {
    const response = await getHistory(id, "", cookie);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      movements: [second.body.movement, first.body.movement],
      nextBefore: null,
    });
  }
  expect(second.body.movement.recordedAt).toBe("2026-12-26T09:00:00.000Z");
});

it("returns every movement exactly once page by page", async () => {
  const id = await addProduct();
  const recorded = await recordReceipts(id, 5);

  // With a limit of 1 or 5, the last page is exactly full.
  for (const [limit, pageSizes] of [
    [1, [1, 1, 1, 1, 1]],
    [2, [2, 2, 1]],
    [5, [5]],
  ] as const) {
    const pages = [];
    let query = `?limit=${limit}`;
    for (;;) {
      const { status, body } = await getHistory(id, query);
      expect(status).toBe(200);
      pages.push(body.movements);
      if (body.nextBefore === null || pages.length > 5) break;
      query = `?limit=${limit}&before=${body.nextBefore}`;
    }

    expect(pages.map((page) => page.length)).toEqual(pageSizes);
    expect(pages.flat()).toEqual(recorded);
  }
});

it("returns 50 movements by default and up to 200", async () => {
  const id = await addProduct();
  const recorded = await recordReceipts(id, 201);

  const byDefault = await getHistory(id);
  expect(byDefault.body.movements).toEqual(recorded.slice(0, 50));
  expect(byDefault.body.nextBefore).toBe(recorded[49].id);

  const longest = await getHistory(id, "?limit=200");
  expect(longest.status).toBe(200);
  expect(longest.body.movements).toEqual(recorded.slice(0, 200));
  expect(longest.body.nextBefore).toBe(recorded[199].id);
});

it("returns 400 for a malformed limit or before", async () => {
  const id = await addProduct();

  for (const query of [
    "limit=0",
    "limit=201",
    "limit=-1",
    "limit=1.5",
    "limit=1e1",
    "limit=abc",
    "limit=",
    "limit=1&limit=2",
    "before=0",
    "before=-1",
    "before=1.5",
    "before=abc",
    "before=",
    "before=1&before=2",
  ]) {
    const response = await getHistory(id, `?${query}`);

    expect(response.status, query).toBe(400);
    expect(response.body).toEqual({
      error: { code: "VALIDATION_ERROR", message: expect.any(String) },
    });
  }
});

it("still shows a deactivated employee in the history", async () => {
  const storekeeper = await addStorekeeper();
  const id = await addProduct();
  await recordReceipt(id, { quantity: 1 }, storekeeper.cookie);

  const deactivation = await request(app)
    .post(`/employees/${storekeeper.id}/deactivate`)
    .set("Cookie", adminCookie);
  expect(deactivation.status).toBe(204);

  expect((await getHistory(id)).body.movements).toMatchObject([
    { recordedBy: { id: storekeeper.id, username: "taras" } },
  ]);
});

it("does not let anyone edit or delete a movement", async () => {
  const storekeeper = await addStorekeeper();
  const id = await addProduct();
  const [movement] = await recordReceipts(id, 1);
  const path = `/products/${id}/movements/${movement.id}`;

  for (const cookie of [adminCookie, storekeeper.cookie]) {
    for (const attempt of [
      request(app).put(path).send({ quantity: 5 }),
      request(app).patch(path).send({ quantity: 5 }),
      request(app).delete(path),
    ]) {
      const response = await attempt.set("Cookie", cookie);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  }
  expect((await getHistory(id)).body.movements).toEqual([movement]);
});

it("returns 404 for the history of an unknown product", async () => {
  expect(await addProduct()).toBe(1);

  for (const id of ["999999", "9".repeat(30), "abc", "1.0", "0", "-1"]) {
    const response = await getHistory(id);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
  }
});

it("requires a session for the history", async () => {
  const response = await getHistory(await addProduct(), "", "");

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
});
