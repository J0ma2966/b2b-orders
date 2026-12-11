-- Поставщик может зарегистрироваться без ИНН (STIR): поле необязательное, уникальность сохраняется для заполненных
ALTER TABLE "Supplier" ALTER COLUMN "inn" DROP NOT NULL;

-- Полный справочник территорий: все области, города областного подчинения и районы (туманы) Узбекистана.
-- Добавляются только недостающие записи; существующие (и их связи с поставщиками и магазинами) не меняются.
-- На пустой базе страна ещё не создана — справочник целиком заполнит prisma/seed.ts.

-- г. Ташкент
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'г. Ташкент', 'REGION', c."id", true, 0
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Алмазарский район', 'DISTRICT', 1),
  ('Бектемирский район', 'DISTRICT', 1),
  ('Мирабадский район', 'DISTRICT', 1),
  ('Мирзо-Улугбекский район', 'DISTRICT', 1),
  ('Сергелийский район', 'DISTRICT', 1),
  ('Учтепинский район', 'DISTRICT', 1),
  ('Чиланзарский район', 'DISTRICT', 1),
  ('Шайхантахурский район', 'DISTRICT', 1),
  ('Юнусабадский район', 'DISTRICT', 1),
  ('Яккасарайский район', 'DISTRICT', 1),
  ('Яшнабадский район', 'DISTRICT', 1),
  ('Янгихаётский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'г. Ташкент'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Ташкентская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Ташкентская область', 'REGION', c."id", true, 1
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Нурафшан', 'CITY', 0),
  ('Алмалык', 'CITY', 0),
  ('Ангрен', 'CITY', 0),
  ('Ахангаран', 'CITY', 0),
  ('Бекабад', 'CITY', 0),
  ('Чирчик', 'CITY', 0),
  ('Янгиюль', 'CITY', 0),
  ('Аккурганский район', 'DISTRICT', 1),
  ('Ахангаранский район', 'DISTRICT', 1),
  ('Бекабадский район', 'DISTRICT', 1),
  ('Бостанлыкский район', 'DISTRICT', 1),
  ('Букинский район', 'DISTRICT', 1),
  ('Зангиатинский район', 'DISTRICT', 1),
  ('Кибрайский район', 'DISTRICT', 1),
  ('Куйичирчикский район', 'DISTRICT', 1),
  ('Паркентский район', 'DISTRICT', 1),
  ('Пскентский район', 'DISTRICT', 1),
  ('Ташкентский район', 'DISTRICT', 1),
  ('Уртачирчикский район', 'DISTRICT', 1),
  ('Чиназский район', 'DISTRICT', 1),
  ('Юкоричирчикский район', 'DISTRICT', 1),
  ('Янгиюльский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Ташкентская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Республика Каракалпакстан
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Республика Каракалпакстан', 'REGION', c."id", true, 2
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Нукус', 'CITY', 0),
  ('Ходжейли', 'CITY', 0),
  ('Турткуль', 'CITY', 0),
  ('Беруни', 'CITY', 0),
  ('Тахиаташ', 'CITY', 0),
  ('Амударьинский район', 'DISTRICT', 1),
  ('Берунийский район', 'DISTRICT', 1),
  ('Бозатауский район', 'DISTRICT', 1),
  ('Караузякский район', 'DISTRICT', 1),
  ('Кегейлийский район', 'DISTRICT', 1),
  ('Кунградский район', 'DISTRICT', 1),
  ('Канлыкульский район', 'DISTRICT', 1),
  ('Муйнакский район', 'DISTRICT', 1),
  ('Нукусский район', 'DISTRICT', 1),
  ('Тахиаташский район', 'DISTRICT', 1),
  ('Тахтакупырский район', 'DISTRICT', 1),
  ('Турткульский район', 'DISTRICT', 1),
  ('Ходжейлийский район', 'DISTRICT', 1),
  ('Чимбайский район', 'DISTRICT', 1),
  ('Шуманайский район', 'DISTRICT', 1),
  ('Элликкалинский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Республика Каракалпакстан'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Андижанская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Андижанская область', 'REGION', c."id", true, 3
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Андижан', 'CITY', 0),
  ('Асака', 'CITY', 0),
  ('Ханабад', 'CITY', 0),
  ('Алтынкульский район', 'DISTRICT', 1),
  ('Андижанский район', 'DISTRICT', 1),
  ('Асакинский район', 'DISTRICT', 1),
  ('Балыкчинский район', 'DISTRICT', 1),
  ('Бозский район', 'DISTRICT', 1),
  ('Булакбашинский район', 'DISTRICT', 1),
  ('Джалакудукский район', 'DISTRICT', 1),
  ('Избасканский район', 'DISTRICT', 1),
  ('Кургантепинский район', 'DISTRICT', 1),
  ('Мархаматский район', 'DISTRICT', 1),
  ('Пахтаабадский район', 'DISTRICT', 1),
  ('Улугнорский район', 'DISTRICT', 1),
  ('Ходжаабадский район', 'DISTRICT', 1),
  ('Шахриханский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Андижанская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Бухарская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Бухарская область', 'REGION', c."id", true, 4
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Бухара', 'CITY', 0),
  ('Каган', 'CITY', 0),
  ('Гиждуван', 'CITY', 0),
  ('Алатский район', 'DISTRICT', 1),
  ('Бухарский район', 'DISTRICT', 1),
  ('Вабкентский район', 'DISTRICT', 1),
  ('Гиждуванский район', 'DISTRICT', 1),
  ('Жондорский район', 'DISTRICT', 1),
  ('Каганский район', 'DISTRICT', 1),
  ('Каракульский район', 'DISTRICT', 1),
  ('Караулбазарский район', 'DISTRICT', 1),
  ('Пешкунский район', 'DISTRICT', 1),
  ('Ромитанский район', 'DISTRICT', 1),
  ('Шафирканский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Бухарская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Джизакская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Джизакская область', 'REGION', c."id", true, 5
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Джизак', 'CITY', 0),
  ('Арнасайский район', 'DISTRICT', 1),
  ('Бахмальский район', 'DISTRICT', 1),
  ('Галляаральский район', 'DISTRICT', 1),
  ('Джизакский район', 'DISTRICT', 1),
  ('Дустликский район', 'DISTRICT', 1),
  ('Зааминский район', 'DISTRICT', 1),
  ('Зарбдарский район', 'DISTRICT', 1),
  ('Зафарабадский район', 'DISTRICT', 1),
  ('Мирзачульский район', 'DISTRICT', 1),
  ('Пахтакорский район', 'DISTRICT', 1),
  ('Фаришский район', 'DISTRICT', 1),
  ('Шараф-Рашидовский район', 'DISTRICT', 1),
  ('Янгиабадский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Джизакская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Кашкадарьинская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Кашкадарьинская область', 'REGION', c."id", true, 6
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Карши', 'CITY', 0),
  ('Шахрисабз', 'CITY', 0),
  ('Гузарский район', 'DISTRICT', 1),
  ('Дехканабадский район', 'DISTRICT', 1),
  ('Камашинский район', 'DISTRICT', 1),
  ('Каршинский район', 'DISTRICT', 1),
  ('Касанский район', 'DISTRICT', 1),
  ('Касбийский район', 'DISTRICT', 1),
  ('Китабский район', 'DISTRICT', 1),
  ('Кукдалинский район', 'DISTRICT', 1),
  ('Миришкорский район', 'DISTRICT', 1),
  ('Мубарекский район', 'DISTRICT', 1),
  ('Нишанский район', 'DISTRICT', 1),
  ('Чиракчинский район', 'DISTRICT', 1),
  ('Шахрисабзский район', 'DISTRICT', 1),
  ('Яккабагский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Кашкадарьинская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Навоийская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Навоийская область', 'REGION', c."id", true, 7
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Навои', 'CITY', 0),
  ('Зарафшан', 'CITY', 0),
  ('Газган', 'CITY', 0),
  ('Канимехский район', 'DISTRICT', 1),
  ('Карманинский район', 'DISTRICT', 1),
  ('Кызылтепинский район', 'DISTRICT', 1),
  ('Навбахорский район', 'DISTRICT', 1),
  ('Нуратинский район', 'DISTRICT', 1),
  ('Тамдынский район', 'DISTRICT', 1),
  ('Учкудукский район', 'DISTRICT', 1),
  ('Хатырчинский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Навоийская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Наманганская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Наманганская область', 'REGION', c."id", true, 8
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Наманган', 'CITY', 0),
  ('Чуст', 'CITY', 0),
  ('Касансайский район', 'DISTRICT', 1),
  ('Мингбулакский район', 'DISTRICT', 1),
  ('Наманганский район', 'DISTRICT', 1),
  ('Нарынский район', 'DISTRICT', 1),
  ('Папский район', 'DISTRICT', 1),
  ('Туракурганский район', 'DISTRICT', 1),
  ('Уйчинский район', 'DISTRICT', 1),
  ('Учкурганский район', 'DISTRICT', 1),
  ('Чартакский район', 'DISTRICT', 1),
  ('Чустский район', 'DISTRICT', 1),
  ('Янгикурганский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Наманганская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Самаркандская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Самаркандская область', 'REGION', c."id", true, 9
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Самарканд', 'CITY', 0),
  ('Каттакурган', 'CITY', 0),
  ('Акдарьинский район', 'DISTRICT', 1),
  ('Булунгурский район', 'DISTRICT', 1),
  ('Джамбайский район', 'DISTRICT', 1),
  ('Иштыханский район', 'DISTRICT', 1),
  ('Каттакурганский район', 'DISTRICT', 1),
  ('Кошрабадский район', 'DISTRICT', 1),
  ('Нарпайский район', 'DISTRICT', 1),
  ('Нурабадский район', 'DISTRICT', 1),
  ('Пайарыкский район', 'DISTRICT', 1),
  ('Пастдаргомский район', 'DISTRICT', 1),
  ('Пахтачийский район', 'DISTRICT', 1),
  ('Самаркандский район', 'DISTRICT', 1),
  ('Тайлакский район', 'DISTRICT', 1),
  ('Ургутский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Самаркандская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Сурхандарьинская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Сурхандарьинская область', 'REGION', c."id", true, 10
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Термез', 'CITY', 0),
  ('Денау', 'CITY', 0),
  ('Алтынсайский район', 'DISTRICT', 1),
  ('Ангорский район', 'DISTRICT', 1),
  ('Байсунский район', 'DISTRICT', 1),
  ('Бандыханский район', 'DISTRICT', 1),
  ('Денауский район', 'DISTRICT', 1),
  ('Джаркурганский район', 'DISTRICT', 1),
  ('Кизирикский район', 'DISTRICT', 1),
  ('Кумкурганский район', 'DISTRICT', 1),
  ('Музрабадский район', 'DISTRICT', 1),
  ('Сариасийский район', 'DISTRICT', 1),
  ('Термезский район', 'DISTRICT', 1),
  ('Узунский район', 'DISTRICT', 1),
  ('Шерабадский район', 'DISTRICT', 1),
  ('Шурчинский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Сурхандарьинская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Сырдарьинская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Сырдарьинская область', 'REGION', c."id", true, 11
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Гулистан', 'CITY', 0),
  ('Янгиер', 'CITY', 0),
  ('Ширин', 'CITY', 0),
  ('Акалтынский район', 'DISTRICT', 1),
  ('Баяутский район', 'DISTRICT', 1),
  ('Гулистанский район', 'DISTRICT', 1),
  ('Мирзаабадский район', 'DISTRICT', 1),
  ('Сайхунабадский район', 'DISTRICT', 1),
  ('Сардобинский район', 'DISTRICT', 1),
  ('Сырдарьинский район', 'DISTRICT', 1),
  ('Хавастский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Сырдарьинская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Ферганская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Ферганская область', 'REGION', c."id", true, 12
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Фергана', 'CITY', 0),
  ('Коканд', 'CITY', 0),
  ('Маргилан', 'CITY', 0),
  ('Кувасай', 'CITY', 0),
  ('Алтыарыкский район', 'DISTRICT', 1),
  ('Багдадский район', 'DISTRICT', 1),
  ('Бешарыкский район', 'DISTRICT', 1),
  ('Бувайдинский район', 'DISTRICT', 1),
  ('Дангаринский район', 'DISTRICT', 1),
  ('Кувинский район', 'DISTRICT', 1),
  ('Куштепинский район', 'DISTRICT', 1),
  ('Риштанский район', 'DISTRICT', 1),
  ('Сохский район', 'DISTRICT', 1),
  ('Ташлакский район', 'DISTRICT', 1),
  ('Узбекистанский район', 'DISTRICT', 1),
  ('Учкуприкский район', 'DISTRICT', 1),
  ('Ферганский район', 'DISTRICT', 1),
  ('Фуркатский район', 'DISTRICT', 1),
  ('Язъяванский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Ферганская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;

-- Хорезмская область
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), 'Хорезмская область', 'REGION', c."id", true, 13
FROM "Territory" c
WHERE c."type" = 'COUNTRY' AND c."parentId" IS NULL AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
INSERT INTO "Territory" ("id", "name", "type", "parentId", "isActive", "sortOrder")
SELECT 'ter_' || replace(gen_random_uuid()::text, '-', ''), v."name", v."type"::"TerritoryType", r."id", true, v."ord"
FROM (VALUES
  ('Ургенч', 'CITY', 0),
  ('Хива', 'CITY', 0),
  ('Питнак', 'CITY', 0),
  ('Багатский район', 'DISTRICT', 1),
  ('Гурленский район', 'DISTRICT', 1),
  ('Кошкупырский район', 'DISTRICT', 1),
  ('Тупроккалинский район', 'DISTRICT', 1),
  ('Ургенчский район', 'DISTRICT', 1),
  ('Хазараспский район', 'DISTRICT', 1),
  ('Ханкинский район', 'DISTRICT', 1),
  ('Хивинский район', 'DISTRICT', 1),
  ('Шаватский район', 'DISTRICT', 1),
  ('Янгиарыкский район', 'DISTRICT', 1),
  ('Янгибазарский район', 'DISTRICT', 1)
) AS v("name", "type", "ord")
JOIN "Territory" r ON r."type" = 'REGION' AND r."name" = 'Хорезмская область'
JOIN "Territory" c ON c."id" = r."parentId" AND c."type" = 'COUNTRY' AND c."name" = 'Узбекистан'
ON CONFLICT ("parentId", "name") DO NOTHING;
