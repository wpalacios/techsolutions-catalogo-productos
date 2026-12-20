/**
 * Lógica PURA de la carga inicial del CSV (sin Nest ni Prisma), para poder probarla aislada.
 *
 * Regla de integridad: ninguna fila se pierde en silencio. Cada fila termina en una de estas categorías:
 *  - producto a cargar (posiblemente con advertencias),
 *  - duplicado exacto de otra fila (se cuenta, no se duplica),
 *  - rechazada, con la lista de motivos.
 * Nunca se "autocorrige" un UPC (no se rellenan ceros ni se reinterpretan letras).
 */

export const EXPECTED_HEADER = [
  'Id',
  'UpcDescription',
  'UpcCode',
  'CategoryCode',
  'SubCategoryCode',
  'DateAdded',
  'UpdatedDate',
  'AddedBy',
  'ModifiedBy',
];

export interface CsvRecord {
  /** Línea física (1-based) donde empieza el registro. */
  line: number;
  fields: string[];
  /** Texto original del registro, tal como viene en el archivo. */
  raw: string;
}

/** Parser CSV (RFC 4180): comillas, comillas escapadas (""), comas y saltos de línea dentro de comillas, CRLF y BOM. */
export function parseCsv(text: string): CsvRecord[] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  let line = 1;
  let recordLine = 1;
  let recordStart = 0;

  const endField = () => {
    fields.push(field);
    field = '';
    fieldWasQuoted = false;
  };
  const endRecord = (endIndex: number) => {
    endField();
    const raw = text.slice(recordStart, endIndex).replace(/\r$/, '');
    const blank = fields.length === 1 && fields[0] === '' && raw.trim() === '';
    if (!blank) records.push({ line: recordLine, fields, raw });
    fields = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === '\n') line++;
        field += c;
      }
      continue;
    }
    if (c === '"' && field === '' && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
    } else if (c === ',') {
      endField();
    } else if (c === '\n') {
      endRecord(i);
      line++;
      recordLine = line;
      recordStart = i + 1;
    } else if (c === '\r' && text[i + 1] === '\n') {
      // se consume junto con el \n
    } else {
      field += c;
    }
  }
  if (recordStart < text.length) endRecord(text.length);
  return records;
}

export interface PlannedProduct {
  sourceLine: number;
  sourceId: number | null;
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

export interface RejectedRow {
  sourceLine: number;
  rawRow: string;
  reasons: string[];
}

export interface RowWarning {
  sourceLine: number;
  message: string;
}

export interface ImportPlan {
  rowsRead: number;
  products: PlannedProduct[];
  rejects: RejectedRow[];
  exactDuplicates: { sourceLine: number; duplicateOfLine: number }[];
  warnings: RowWarning[];
  categories: string[];
  subCategories: { categoryCode: string; code: string }[];
}

const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** Fecha ISO 8601 UTC estricta. Rechaza fechas inexistentes (p. ej. 30 de febrero) comparando ida y vuelta. */
export function parseStrictUtc(value: string): Date | null {
  if (!UTC_ISO.test(value)) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19) + 'Z' === value ? d : null;
}

type RowResult =
  | { ok: true; product: PlannedProduct; warnings: string[] }
  | { ok: false; reasons: string[] };

export function validateRow(record: CsvRecord): RowResult {
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (record.fields.length !== EXPECTED_HEADER.length) {
    return {
      ok: false,
      reasons: [
        `Número de columnas inválido: se esperaban ${EXPECTED_HEADER.length} y llegaron ${record.fields.length} (¿coma sin comillas dentro de un campo?)`,
      ],
    };
  }

  const [id, description, upc, cat, sub, added, updated, addedBy, modifiedBy] = record.fields.map((f) => f.trim());

  if (!/^\d{12}$/.test(upc)) {
    reasons.push(`UpcCode inválido ("${upc}"): debe tener exactamente 12 dígitos numéricos`);
  }

  const categoryCode = cat.toUpperCase();
  const subCategoryCode = sub.toUpperCase();
  if (!categoryCode) reasons.push('CategoryCode vacío');
  if (!subCategoryCode) reasons.push('SubCategoryCode vacío');
  // Mismo formato que valida la API (ProductDto): si no, el producto cargado no se podría editar luego desde el formulario.
  if (categoryCode && !/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(categoryCode)) {
    reasons.push(`CategoryCode inválido ("${categoryCode}"): solo letras, números y guiones (máximo 20 caracteres)`);
  }
  if (subCategoryCode && !/^[A-Z0-9][A-Z0-9-]{0,39}$/.test(subCategoryCode)) {
    reasons.push(`SubCategoryCode inválido ("${subCategoryCode}"): solo letras, números y guiones (máximo 40 caracteres)`);
  }
  if (categoryCode && subCategoryCode && !subCategoryCode.startsWith(`${categoryCode}-`)) {
    reasons.push(`SubCategoryCode "${subCategoryCode}" no pertenece a la categoría "${categoryCode}"`);
  }

  const dateAdded = parseStrictUtc(added);
  if (!dateAdded) reasons.push(`DateAdded inválida ("${added}"): se espera ISO 8601 UTC (YYYY-MM-DDTHH:mm:ssZ) y una fecha real`);
  const updatedDate = parseStrictUtc(updated);
  if (!updatedDate) reasons.push(`UpdatedDate inválida ("${updated}"): se espera ISO 8601 UTC (YYYY-MM-DDTHH:mm:ssZ) y una fecha real`);

  if (!addedBy) reasons.push('AddedBy vacío');
  if (!modifiedBy) reasons.push('ModifiedBy vacío');

  if (reasons.length > 0 || !dateAdded || !updatedDate) return { ok: false, reasons };

  let sourceId: number | null = null;
  if (/^\d+$/.test(id)) sourceId = Number(id);
  else warnings.push(`Id de origen no numérico ("${id}"); se guarda sin Id de origen`);
  if (!description) warnings.push('UpcDescription vacía');
  if (updatedDate < dateAdded) warnings.push('UpdatedDate es anterior a DateAdded');

  return {
    ok: true,
    warnings,
    product: {
      sourceLine: record.line,
      sourceId,
      upcCode: upc,
      upcDescription: description || null,
      categoryCode,
      subCategoryCode,
      dateAdded,
      updatedDate,
      addedBy,
      modifiedBy,
    },
  };
}

function fingerprint(p: PlannedProduct): string {
  return JSON.stringify([
    p.sourceId,
    p.upcCode,
    p.upcDescription,
    p.categoryCode,
    p.subCategoryCode,
    p.dateAdded.toISOString(),
    p.updatedDate.toISOString(),
    p.addedBy,
    p.modifiedBy,
  ]);
}

export function planImport(csvText: string): ImportPlan {
  const records = parseCsv(csvText);
  if (records.length === 0) throw new Error('El CSV está vacío');

  const header = records[0].fields.map((f) => f.trim());
  if (header.join(',') !== EXPECTED_HEADER.join(',')) {
    throw new Error(`Encabezado inesperado. Se esperaba: ${EXPECTED_HEADER.join(',')}. Llegó: ${header.join(',')}`);
  }

  const plan: ImportPlan = {
    rowsRead: 0,
    products: [],
    rejects: [],
    exactDuplicates: [],
    warnings: [],
    categories: [],
    subCategories: [],
  };
  const byUpc = new Map<string, { fingerprint: string; line: number }>();
  const categories = new Set<string>();
  const subCategories = new Map<string, { categoryCode: string; code: string }>();

  for (const record of records.slice(1)) {
    plan.rowsRead++;
    const result = validateRow(record);
    if (!result.ok) {
      plan.rejects.push({ sourceLine: record.line, rawRow: record.raw, reasons: result.reasons });
      continue;
    }
    const p = result.product;
    const seen = byUpc.get(p.upcCode);
    if (seen) {
      if (seen.fingerprint === fingerprint(p)) {
        plan.exactDuplicates.push({ sourceLine: record.line, duplicateOfLine: seen.line });
      } else {
        plan.rejects.push({
          sourceLine: record.line,
          rawRow: record.raw,
          reasons: [`UPC duplicado: ya se cargó en la línea ${seen.line} con datos distintos (se conserva la primera aparición)`],
        });
      }
      continue;
    }
    byUpc.set(p.upcCode, { fingerprint: fingerprint(p), line: record.line });
    for (const message of result.warnings) plan.warnings.push({ sourceLine: record.line, message });
    categories.add(p.categoryCode);
    subCategories.set(p.subCategoryCode, { categoryCode: p.categoryCode, code: p.subCategoryCode });
    plan.products.push(p);
  }

  plan.categories = [...categories].sort();
  plan.subCategories = [...subCategories.values()].sort((a, b) => a.code.localeCompare(b.code));
  return plan;
}
