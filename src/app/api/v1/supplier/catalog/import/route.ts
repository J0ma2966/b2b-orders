import { planImport } from "@/lib/catalog-import";
import { parseImportTable } from "@/lib/catalog-import-core";
import { readXlsx, XlsxError } from "@/lib/xlsx";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readFields, tOf } from "@/lib/api/http";
import { IMPORT_MAX_BYTES, importPayload, planDto, rowErrors } from "@/lib/api/catalog-import";

// Шаг 1 загрузки каталога из Excel: multipart/form-data с файлом .xlsx в поле file.
// Ничего не меняет — показывает, что изменится (новые товары, единицы, цены, приход) и какие
// строки будут пропущены. Чтобы применить, отправьте payload в POST /supplier/catalog/import/apply.
// Шаблон — GET /supplier/export/catalog.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const { files } = await readFields(req);
  const file = files("file")[0];
  const bad = (message: string) => new ApiError(400, "validation_error", "Проверьте данные", undefined, { file: [message] });
  if (!file) throw bad("Выберите файл Excel (.xlsx)");
  if (file.size > IMPORT_MAX_BYTES) throw bad("Файл больше 5 МБ — загрузите его частями");
  let table: (string | number | null)[][];
  try {
    table = readXlsx(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof XlsxError) throw bad(e.message);
    if (e instanceof RangeError) throw bad("Файл слишком большой");
    throw bad("Файл не похож на Excel (.xlsx)");
  }
  const t = tOf(req);
  const { rows, errors } = parseImportTable(table);
  if (rows.length === 0) throw new ApiError(422, "rejected", "В файле нет строк для загрузки", undefined, undefined, { rowErrors: rowErrors(errors, t) });
  const plan = await planImport(ctx.supplier.id, rows);
  return json({
    fileName: file.name.slice(0, 120),
    rows: rows.length,
    plan: planDto(plan),
    // Строки, которые будут пропущены, с номером строки в файле
    rowErrors: rowErrors(errors, t),
    payload: importPayload(rows),
  });
});
