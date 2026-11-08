/**
 * @file store.ts
 * @description The Store section's editor import (Store plugin). The shop's API
 * sends no CORS headers, so the editor asks the web server instead:
 *  - POST /api/v1/store/catalog  {pageId}        → every shop product as picker rows;
 *  - POST /api/v1/store/products {pageId, ids}   → those products with variant prices,
 *    stock and photos, ready to store in the section.
 * Both only read The Role Rotation Store (services/store-catalog.ts). Gated like the
 * other page tools: signed in, rate limited, and allowed to edit `pageId`.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { storeImportLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { STORE_MAX_PRODUCTS } from "../../shared/store-catalog.js";
import { listStoreCatalog, loadStoreProducts } from "../services/store-catalog.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const catalogSchema = z.object({ pageId: z.guid() });

const productsSchema = z.object({
  pageId: z.guid(),
  ids: z.array(z.number().int().positive()).min(1).max(STORE_MAX_PRODUCTS),
});

router.post(
  "/store/catalog",
  requireAuth,
  storeImportLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(catalogSchema, async (req, res) => {
    try {
      res.json(await listStoreCatalog());
    } catch (error) {
      getLogger().warn({ err: error, pageId: req.body.pageId }, "store catalog unavailable");
      res.status(502).json({ error: "The store could not be reached. Try again in a minute." });
    }
  }),
);

router.post(
  "/store/products",
  requireAuth,
  storeImportLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(productsSchema, async (req, res) => {
    const ids = [...new Set(req.body.ids)];
    try {
      const result = await loadStoreProducts(ids);
      getLogger().info({ pageId: req.body.pageId, products: result.products.length, missing: result.missing.length }, "store products imported");
      res.json({ ...result, updatedAt: new Date().toISOString() });
    } catch (error) {
      getLogger().warn({ err: error, pageId: req.body.pageId }, "store products unavailable");
      res.status(502).json({ error: "The store could not be reached. Try again in a minute." });
    }
  }),
);

export { router as storeRoutes };
