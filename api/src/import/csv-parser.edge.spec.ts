import { parseCsv, planImport } from './csv-import';

describe('parseCsv (casos límite)', () => {
  it('HU-01 CA-3: un campo entre comillas puede contener saltos de línea y conserva la numeración física', () => {
    const records = parseCsv('a,b\n"linea1\nlinea2",x\nc,d\n');
    expect(records.map((r) => r.fields)).toEqual([['a', 'b'], ['linea1\nlinea2', 'x'], ['c', 'd']]);
    expect(records.map((r) => r.line)).toEqual([1, 2, 4]);
  });

  it('saltos CRLF dentro y fuera de comillas', () => {
    const records = parseCsv('a,b\r\n"x\r\ny",z\r\n');
    expect(records[1].fields).toEqual(['x\r\ny', 'z']);
    expect(records[1].raw).toContain('"x');
  });

  it('BOM al inicio no contamina el primer encabezado', () => {
    expect(parseCsv('\uFEFFId,Otro\n1,2')[0].fields[0]).toBe('Id');
  });

  it('comilla sin cerrar: el resto del archivo cae en el último campo y no se pierde ni se cuelga', () => {
    const records = parseCsv('a,b\n1,"sin cerrar\n2,3\n');
    expect(records).toHaveLength(2);
    expect(records[1].fields[1]).toBe('sin cerrar\n2,3\n');
  });

  it('sin salto de línea final procesa la última fila', () => {
    expect(parseCsv('a,b\n1,2').map((r) => r.fields)).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('una fila en blanco al final (o solo con espacios) se ignora; una con comas no', () => {
    expect(parseCsv('a\n1\n\n')).toHaveLength(2);
    expect(parseCsv('a\n1\n   \n')).toHaveLength(3);
    expect(parseCsv('a,b\n,\n')[1].fields).toEqual(['', '']);
  });

  it('archivo vacío produce cero registros', () => {
    expect(parseCsv('')).toEqual([]);
  });

  it('una comilla en medio de un campo sin comillas se conserva literal', () => {
    expect(parseCsv('a\nAgua 5" tubo')[1].fields).toEqual(['Agua 5" tubo']);
  });

  it('planImport con CSV vacío lanza error claro', () => {
    expect(() => planImport('')).toThrow('El CSV está vacío');
  });
});
