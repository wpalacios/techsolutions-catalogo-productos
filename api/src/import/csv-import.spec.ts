import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv, parseStrictUtc, planImport, validateRow } from './csv-import';

const HEADER = 'Id,UpcDescription,UpcCode,CategoryCode,SubCategoryCode,DateAdded,UpdatedDate,AddedBy,ModifiedBy';
const ok = '2026-01-15T14:30:00Z';
const row = (over: Partial<Record<string, string>> = {}) => {
  const v = { id: '1', d: 'Leche 1L', upc: '778100434956', c: 'LAC', s: 'LAC-LEC', a: ok, u: ok, ab: 'x', mb: 'y', ...over };
  return [v.id, v.d, v.upc, v.c, v.s, v.a, v.u, v.ab, v.mb].join(',');
};

describe('parseCsv', () => {
  it('maneja comillas, comas internas, comillas escapadas, CRLF y BOM', () => {
    const records = parseCsv(`\uFEFFa,b\r\n"x, y","di ""hola"""\r\n`);
    expect(records.map((r) => r.fields)).toEqual([
      ['a', 'b'],
      ['x, y', 'di "hola"'],
    ]);
  });

  it('ignora líneas vacías y numera las líneas físicas', () => {
    const records = parseCsv('a\n\nb\n');
    expect(records.map((r) => [r.line, r.fields[0]])).toEqual([
      [1, 'a'],
      [3, 'b'],
    ]);
  });
});

describe('parseStrictUtc', () => {
  it('acepta fechas ISO UTC reales y rechaza inexistentes o con otro formato', () => {
    expect(parseStrictUtc(ok)).toBeInstanceOf(Date);
    expect(parseStrictUtc('2026-02-30T10:00:00Z')).toBeNull();
    expect(parseStrictUtc('15/03/2026 10:00')).toBeNull();
    expect(parseStrictUtc('2026-01-15T14:30:00')).toBeNull();
  });
});

describe('validateRow', () => {
  const validate = (line: string) => validateRow(parseCsv(line)[0]);

  it('acepta una fila válida y normaliza códigos y espacios', () => {
    const r = validate(row({ upc: ' 778100434956 ', c: 'lac', s: 'lac-lec' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.product.upcCode).toBe('778100434956');
      expect(r.product.categoryCode).toBe('LAC');
      expect(r.product.subCategoryCode).toBe('LAC-LEC');
    }
  });

  it.each([
    ['UPC de 11 dígitos', row({ upc: '10433218194' }), 'UpcCode'],
    ['UPC en notación científica', row({ upc: '4.24E+11' }), 'UpcCode'],
    ['UPC con letra O', row({ upc: '32871O122691' }), 'UpcCode'],
    ['categoría vacía', row({ c: '' }), 'CategoryCode vacío'],
    ['subcategoría vacía', row({ s: '' }), 'SubCategoryCode vacío'],
    ['subcategoría de otra categoría', row({ c: 'BEB', s: 'LAC-LEC' }), 'no pertenece'],
    ['fecha inexistente', row({ a: '2026-02-30T10:00:00Z' }), 'DateAdded'],
  ])('rechaza: %s', (_name, line, reason) => {
    const r = validate(line);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.join(' ')).toContain(reason);
  });

  it('rechaza una fila con columnas de más (coma sin comillas)', () => {
    const r = validate(row() + ',sobrante');
    expect(r.ok).toBe(false);
  });

  it('carga con advertencia: descripción vacía y UpdatedDate anterior a DateAdded', () => {
    const r = validate(row({ d: '', u: '2025-01-01T00:00:00Z' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.product.upcDescription).toBeNull();
      expect(r.warnings).toHaveLength(2);
    }
  });
});

describe('planImport', () => {
  it('cuenta duplicados exactos y rechaza el mismo UPC con datos distintos', () => {
    const csv = [HEADER, row(), row(), row({ d: 'Otro nombre' })].join('\n');
    const plan = planImport(csv);
    expect(plan.rowsRead).toBe(3);
    expect(plan.products).toHaveLength(1);
    expect(plan.exactDuplicates).toEqual([{ sourceLine: 3, duplicateOfLine: 2 }]);
    expect(plan.rejects).toHaveLength(1);
  });

  it('falla si el encabezado no es el esperado', () => {
    expect(() => planImport('a,b,c\n1,2,3')).toThrow('Encabezado inesperado');
  });

  it('procesa el CSV oficial sin perder ninguna fila', () => {
    const plan = planImport(readFileSync(join(__dirname, '../../../data/productos.csv'), 'utf8'));
    expect(plan.rowsRead).toBe(120);
    expect(plan.products.length + plan.exactDuplicates.length + plan.rejects.length).toBe(plan.rowsRead);
    expect(plan.products).toHaveLength(109);
    expect(plan.rejects).toHaveLength(10);
    expect(plan.exactDuplicates).toHaveLength(1);
    // Se conserva el cero inicial del UPC y se aplica trim / mayúsculas
    expect(plan.products.find((p) => p.upcCode === '010433218194')).toBeDefined();
    expect(plan.products.find((p) => p.upcCode === '863794026546')).toBeDefined();
    expect(plan.products.find((p) => p.upcCode === '235116155942')?.subCategoryCode).toBe('LAC-YOG');
    // Campos con comas y comillas dobles intactos
    expect(plan.products.find((p) => p.upcCode === '310341316471')?.upcDescription).toBe('Galletas de Avena, Pasas y Miel 300g');
    expect(plan.products.find((p) => p.upcCode === '525534192835')?.upcDescription).toBe('Agua "Premium" Alcalina 600ml');
  });
});
