import { z } from "zod";

// Поля лимита минимальной суммы заказа (/api/v1/supplier/min-order)
export const limitFields = {
  name: z.string().trim().min(1, "Введите название лимита").max(60, "Не длиннее 60 символов"),
  amount: z.number().gt(0, "Укажите сумму больше нуля").max(1e12),
  // Районы поставщика (territoryId из GET /supplier/territory). Район из другого лимита переходит в этот.
  territoryIds: z.array(z.string().min(1)).max(2000),
};
