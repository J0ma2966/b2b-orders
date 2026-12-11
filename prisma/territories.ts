// Справочник территорий Узбекистана (все области, города и районы). Супер-админ может дополнять его в интерфейсе.
import { UZ_TERRITORIES } from "../src/lib/i18n/territories";

export const REGIONS: { name: string; cities: string[]; districts?: string[] }[] = UZ_TERRITORIES.map((r) => ({
  name: r.name[0],
  cities: r.cities.map((c) => c[0]),
  districts: r.districts.map((d) => d[0]),
}));
