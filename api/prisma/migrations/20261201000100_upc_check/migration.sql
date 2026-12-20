-- Prisma no modela CHECK: el UPC debe ser siempre de exactamente 12 dígitos.
ALTER TABLE "products"
  ADD CONSTRAINT "products_upc_code_format_chk" CHECK ("upc_code" ~ '^[0-9]{12}$');
