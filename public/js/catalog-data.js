// Commercial catalog, 14 categories, banners, promo codes & loyalty defaults for «Мира и Папа»

export const SEED_STORE = {
  name: 'Мира и Папа',
  slogan: 'С заботой о вашей семье',
  subtitle: 'Свежие продукты за 30 минут',
  phone: '+7 (999) 555-01-23',
  address: 'ул. Мира, д. 12 — Магазин «Мира и Папа»',
  freeDeliveryFrom: 1000,
  deliveryFee: 99,
  serviceFee: 0,
  etaMinutesMin: 25,
  etaMinutesMax: 35,
  workingHours: '08:00 – 23:00',
  paymentMode: 'test', // 'test' = labelled test prepayment (no real money); set to 'off' until acquiring is connected
  overweightTolerancePct: 15,
  autoMarkdownDays: 3,
  autoMarkdownPct: 25,
  loyalty: {
    enabled: false, // Owner activates explicitly in production; configurable in Admin
    testModePreview: true,
    cashbackPct: 3,
    bonusRateRub: 1,
    maxRedeemPct: 30,
    favoriteProductDiscountPct: 10,
    birthdayBonus: 300,
    referralBonus: 200
  }
};

export const SEED_CATEGORIES = [
  { id: 'cat_veg', name: 'Овощи и фрукты', legacyNames: ['Овощи и фрукты'], subcategories: ['Овощи', 'Фрукты', 'Зелень'], color: '#E8F7EE', image: './assets/products/p1.webp', sortOrder: 1, active: true },
  { id: 'cat_dairy', name: 'Молоко, яйца и сыры', legacyNames: ['Молочное и сыры', 'Молоко, яйца и сыры'], subcategories: ['Молоко', 'Сыры', 'Творог и сметана', 'Яйца и масло'], color: '#E8F3FF', image: './assets/products/p7.webp', sortOrder: 2, active: true },
  { id: 'cat_bakery', name: 'Хлеб и выпечка', legacyNames: ['Хлеб и выпечка'], subcategories: ['Хлеб', 'Выпечка', 'Лаваш'], color: '#FFF4E5', image: './assets/products/p15.webp', sortOrder: 3, active: true },
  { id: 'cat_meat', name: 'Мясо и птица', legacyNames: ['Мясо и птица'], subcategories: ['Птица', 'Фарш', 'Колбасы и сосиски'], color: '#FFEBEB', image: './assets/products/p17.webp', sortOrder: 4, active: true },
  { id: 'cat_fish', name: 'Рыба и морепродукты', legacyNames: ['Рыба и морепродукты'], subcategories: ['Охлаждённая рыба', 'Морепродукты'], color: '#E6F7F8', image: './assets/products/p25.webp', sortOrder: 5, active: true },
  { id: 'cat_frozen', name: 'Замороженные продукты', legacyNames: ['Замороженные продукты'], subcategories: ['Мороженое', 'Полуфабрикаты'], color: '#EAF2FF', image: './assets/products/p30.webp', sortOrder: 6, active: true },
  { id: 'cat_drinks', name: 'Вода и напитки', legacyNames: ['Напитки', 'Вода и напитки'], subcategories: ['Вода', 'Соки и морсы'], color: '#E9F6FE', image: './assets/products/p26.webp', sortOrder: 7, active: true },
  { id: 'cat_sweets', name: 'Сладости', legacyNames: ['Сладости и снеки', 'Сладости'], subcategories: ['Шоколад', 'Печенье', 'Десерты'], color: '#FFF0F5', image: './assets/products/p28.webp', sortOrder: 8, active: true },
  { id: 'cat_grocery', name: 'Бакалея', legacyNames: ['Бакалея'], subcategories: ['Макароны', 'Крупы', 'Масла', 'Кофе и чай'], color: '#F5EFE6', image: './assets/products/p24.webp', sortOrder: 9, active: true },
  { id: 'cat_ready', name: 'Готовая еда', legacyNames: ['Готовая еда'], subcategories: ['Завтраки', 'Салаты', 'Обеды'], color: '#FFF3E8', image: './assets/products/p5.webp', sortOrder: 10, active: true },
  { id: 'cat_kids', name: 'Детские товары', legacyNames: ['Детские товары'], subcategories: ['Питание', 'Напитки'], color: '#F0F9E8', image: './assets/products/p4.webp', sortOrder: 11, active: true },
  { id: 'cat_home', name: 'Товары для дома', legacyNames: ['Товары для дома'], subcategories: ['Кухня', 'Уборка'], color: '#F1F3F5', image: './assets/products/p23.webp', sortOrder: 12, active: true },
  { id: 'cat_pets', name: 'Товары для животных', legacyNames: ['Товары для животных'], subcategories: ['Для кошек', 'Для собак'], color: '#F4EEFF', image: './assets/products/p22.webp', sortOrder: 13, active: true },
  { id: 'cat_promo', name: 'Акции', legacyNames: ['Акции'], subcategories: ['Скидки дня', 'Выгодно'], color: '#FFE8EC', image: './assets/products/p3.webp', sortOrder: 14, active: true }
];

export const SEED_BANNERS = [
  {
    id: 'b1',
    title: 'Свежие продукты за 30 минут',
    subtitle: 'Собираем вручную с полки магазина у дома «Мира и Папа»',
    cta: 'В каталог',
    actionType: 'catalog',
    actionTarget: 'all',
    bgGradient: 'linear-gradient(135deg, #00875A 0%, #073D30 100%)',
    textColor: '#FFFFFF',
    badge: 'Быстрая доставка',
    image: './assets/products/p1.webp',
    sortOrder: 1,
    active: true
  },
  {
    id: 'b2',
    title: 'Бесплатная доставка от 1 000 ₽',
    subtitle: 'Порог считается по сумме товаров без учёта доставки',
    cta: 'Собрать корзину',
    actionType: 'filter',
    actionTarget: 'hit',
    bgGradient: 'linear-gradient(135deg, #073D30 0%, #0B5E42 100%)',
    textColor: '#FFFFFF',
    badge: 'Выгодно',
    image: './assets/products/p3.webp',
    sortOrder: 2,
    active: true
  },
  {
    id: 'b3',
    title: 'Фрукты и овощи недели',
    subtitle: 'Розовые помидоры, сладкие яблоки Гала и спелое авокадо',
    cta: 'Смотреть',
    actionType: 'category',
    actionTarget: 'Овощи и фрукты',
    bgGradient: 'linear-gradient(135deg, #FF632E 0%, #E0471A 100%)',
    textColor: '#FFFFFF',
    badge: 'Свежий завоз',
    image: './assets/products/p5.webp',
    sortOrder: 3,
    active: true
  },
  {
    id: 'b4',
    title: 'Всё для семейного завтрака',
    subtitle: 'Фермерское молоко, густая сметана, свежие круассаны и кофе',
    cta: 'Выбрать к завтраку',
    actionType: 'category',
    actionTarget: 'Молоко, яйца и сыры',
    bgGradient: 'linear-gradient(135deg, #1E5A46 0%, #00875A 100%)',
    textColor: '#FFFFFF',
    badge: 'Утро с семьёй',
    image: './assets/products/p15.webp',
    sortOrder: 4,
    active: true
  },
  {
    id: 'b5',
    title: 'Выгодные покупки сегодня',
    subtitle: 'Скидки дня на любимые продукты каждой семьи',
    cta: 'Все акции',
    actionType: 'filter',
    actionTarget: 'promo',
    bgGradient: 'linear-gradient(135deg, #E92846 0%, #B81934 100%)',
    textColor: '#FFFFFF',
    badge: 'Скидки дня',
    image: './assets/products/p9.webp',
    sortOrder: 5,
    active: true
  }
];

export const SEED_PROMOCODES = [
  { id: 'pc1', code: 'MIRA100', type: 'fixed', value: 100, minOrder: 800, active: true, description: 'Скидка 100 ₽ при заказе от 800 ₽', usesCount: 0, maxUses: 1000 },
  { id: 'pc2', code: 'SEMIA10', type: 'percent', value: 10, minOrder: 1200, active: true, description: 'Скидка 10% на семейную корзину от 1200 ₽', usesCount: 0, maxUses: 500 }
];

// All 30 audited products with local WebP images (p1 tomatoes & p11 sour cream fixed!)
// Note: We do NOT invent manufacturer/KBJU/composition data unless explicitly entered by store admin.
export const SEED_PRODUCTS = [
  { id: 'p1', sku: 'MP-1001', barcode: '4607001001011', name: 'Помидоры розовые фермерские', category: 'Овощи и фрукты', subcategory: 'Овощи', price: 289, oldPrice: 339, costPrice: 195, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 24, reserved: 0, minStock: 5, shelf: 'А-01', supplier: 'Ферма Юг', expiryDate: '2027-01-07', hit: true, isNew: false, image: './assets/products/p1.webp', emoji: '🍅', accent: '#FEE2E2', description: 'Сладкие, мясистые розовые томаты, отбираем вручную перед сборкой.' },
  { id: 'p2', sku: 'MP-1002', barcode: '4607001001028', name: 'Огурцы хрустящие короткие', category: 'Овощи и фрукты', subcategory: 'Овощи', price: 179, oldPrice: null, costPrice: 120, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 30, reserved: 0, minStock: 6, shelf: 'А-02', supplier: 'Ферма Юг', expiryDate: '2027-01-06', hit: false, isNew: false, image: './assets/products/p2.webp', emoji: '🥒', accent: '#DCFCE7', description: 'Свежий сбор, ароматные и тонкокожие.' },
  { id: 'p3', sku: 'MP-1003', barcode: '4607001001035', name: 'Яблоки Гала отборные', category: 'Овощи и фрукты', subcategory: 'Фрукты', price: 149, oldPrice: 175, costPrice: 98, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 42, reserved: 0, minStock: 8, shelf: 'А-03', supplier: 'Сады Кубани', expiryDate: '2027-01-20', hit: true, isNew: false, image: './assets/products/p3.webp', emoji: '🍎', accent: '#FFEDD5', description: 'Сочные, сладкие, хрустящие яблоки.' },
  { id: 'p4', sku: 'MP-1004', barcode: '4607001001042', name: 'Бананы спелые Эквадор', category: 'Овощи и фрукты', subcategory: 'Фрукты', price: 159, oldPrice: null, costPrice: 108, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 35, reserved: 0, minStock: 8, shelf: 'А-04', supplier: 'ФруктТрейд', expiryDate: '2027-01-05', hit: true, isNew: false, image: './assets/products/p4.webp', emoji: '🍌', accent: '#FEF9C3', description: 'Отборные жёлтые бананы.' },
  { id: 'p5', sku: 'MP-1005', barcode: '4607001001059', name: 'Авокадо Хасс спелое', category: 'Овощи и фрукты', subcategory: 'Фрукты', price: 169, oldPrice: 199, costPrice: 112, unit: 'шт', weightLabel: '1 шт (~180 г)', weighted: false, step: 1, minQty: 1, inStock: true, stock: 18, reserved: 0, minStock: 4, shelf: 'А-05', supplier: 'ФруктТрейд', expiryDate: '2027-01-04', hit: true, isNew: true, image: './assets/products/p5.webp', emoji: '🥑', accent: '#ECFCCB', description: 'Мягкое, готово к тостам и салатам.' },
  { id: 'p6', sku: 'MP-1006', barcode: '4607001001066', name: 'Картофель мытый молодой', category: 'Овощи и фрукты', subcategory: 'Овощи', price: 89, oldPrice: null, costPrice: 54, unit: 'кг', weightLabel: 'от 1 кг', weighted: true, step: 1, minQty: 1, inStock: true, stock: 60, reserved: 0, minStock: 10, shelf: 'А-06', supplier: 'Ферма Юг', expiryDate: '2027-02-01', hit: false, isNew: false, image: './assets/products/p6.webp', emoji: '🥔', accent: '#FEF3C7', description: 'Чистый, ровный картофель с тонкой кожурой.' },

  { id: 'p7', sku: 'MP-2001', barcode: '4607002002017', name: 'Молоко фермерское 3.2%', category: 'Молоко, яйца и сыры', subcategory: 'Молоко', price: 98, oldPrice: null, costPrice: 66, unit: 'шт', weightLabel: '1 л', weighted: false, step: 1, minQty: 1, inStock: true, stock: 28, reserved: 0, minStock: 6, shelf: 'Б-01', supplier: 'Молочный Край', expiryDate: '2027-01-05', hit: true, isNew: false, image: './assets/products/p7.webp', emoji: '🥛', accent: '#E0F2FE', description: 'Бутылка 1 л, утренний завоз.' },
  { id: 'p8', sku: 'MP-2002', barcode: '4607002002024', name: 'Творог домашний 5%', category: 'Молоко, яйца и сыры', subcategory: 'Творог и сметана', price: 119, oldPrice: 135, costPrice: 78, unit: 'шт', weightLabel: '200 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 20, reserved: 0, minStock: 5, shelf: 'Б-02', supplier: 'Молочный Край', expiryDate: '2027-01-04', hit: false, isNew: false, image: './assets/products/p8.webp', emoji: '🥣', accent: '#F1F5F9', description: '200 г, мягкий рассыпчатый творог.' },
  { id: 'p9', sku: 'MP-2003', barcode: '4607002002031', name: 'Сыр Российский выдержанный', category: 'Молоко, яйца и сыры', subcategory: 'Сыры', price: 780, oldPrice: 860, costPrice: 540, unit: 'кг', weightLabel: 'от 200 г', weighted: true, step: 0.2, minQty: 0.2, inStock: true, stock: 12, reserved: 0, minStock: 3, shelf: 'Б-03', supplier: 'Сыроварня', expiryDate: '2027-01-25', hit: true, isNew: false, image: './assets/products/p9.webp', emoji: '🧀', accent: '#FEF3C7', description: 'Отрежем свежий кусок на весах.' },
  { id: 'p10', sku: 'MP-2004', barcode: '4607002002048', name: 'Яйца куриные С1 отборные', category: 'Молоко, яйца и сыры', subcategory: 'Яйца и масло', price: 129, oldPrice: null, costPrice: 88, unit: 'уп', weightLabel: '10 шт', weighted: false, step: 1, minQty: 1, inStock: true, stock: 34, reserved: 0, minStock: 8, shelf: 'Б-04', supplier: 'Птицефабрика', expiryDate: '2027-01-18', hit: true, isNew: false, image: './assets/products/p10.webp', emoji: '🥚', accent: '#FFFBEB', description: 'Упаковка 10 шт, яркий желток.' },
  { id: 'p11', sku: 'MP-2005', barcode: '4607002002055', name: 'Сметана деревенская 20%', category: 'Молоко, яйца и сыры', subcategory: 'Творог и сметана', price: 109, oldPrice: null, costPrice: 72, unit: 'шт', weightLabel: '300 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 22, reserved: 0, minStock: 5, shelf: 'Б-05', supplier: 'Молочный Край', expiryDate: '2027-01-06', hit: false, isNew: false, image: './assets/products/p11.webp', emoji: '🍶', accent: '#F8FAFC', description: 'Стакан 300 г, густая натуральная сметана.' },
  { id: 'p12', sku: 'MP-2006', barcode: '4607002002062', name: 'Масло сливочное 82.5%', category: 'Молоко, яйца и сыры', subcategory: 'Яйца и масло', price: 189, oldPrice: 215, costPrice: 132, unit: 'шт', weightLabel: '180 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 26, reserved: 0, minStock: 6, shelf: 'Б-06', supplier: 'Молочный Край', expiryDate: '2027-01-30', hit: false, isNew: false, image: './assets/products/p12.webp', emoji: '🧈', accent: '#FEF9C3', description: 'Пачка 180 г, ГОСТ из свежих сливок.' },

  { id: 'p13', sku: 'MP-3001', barcode: '4607003003013', name: 'Батон нарезной свежий', category: 'Хлеб и выпечка', subcategory: 'Хлеб', price: 54, oldPrice: null, costPrice: 34, unit: 'шт', weightLabel: '400 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 25, reserved: 0, minStock: 6, shelf: 'В-01', supplier: 'Пекарня №1', expiryDate: '2027-01-03', hit: true, isNew: false, image: './assets/products/p13.webp', emoji: '🥖', accent: '#FEF3C7', description: '400 г, мягкий, утренняя выпечка.' },
  { id: 'p14', sku: 'MP-3002', barcode: '4607003003020', name: 'Хлеб Бородинский ремесленный', category: 'Хлеб и выпечка', subcategory: 'Хлеб', price: 68, oldPrice: null, costPrice: 42, unit: 'шт', weightLabel: '350 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 18, reserved: 0, minStock: 4, shelf: 'В-02', supplier: 'Пекарня №1', expiryDate: '2027-01-04', hit: false, isNew: false, image: './assets/products/p14.webp', emoji: '🍞', accent: '#F5E6D3', description: '350 г, на закваске с кориандром.' },
  { id: 'p15', sku: 'MP-3003', barcode: '4607003003037', name: 'Круассан сливочный тёплый', category: 'Хлеб и выпечка', subcategory: 'Выпечка', price: 89, oldPrice: 109, costPrice: 52, unit: 'шт', weightLabel: '75 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 16, reserved: 0, minStock: 4, shelf: 'В-03', supplier: 'Пекарня №1', expiryDate: '2027-01-02', hit: true, isNew: true, image: './assets/products/p15.webp', emoji: '🥐', accent: '#FFEDD5', description: 'Слоёный, хрустящий круассан, 75 г.' },
  { id: 'p16', sku: 'MP-3004', barcode: '4607003003044', name: 'Лаваш армянский тонкий', category: 'Хлеб и выпечка', subcategory: 'Лаваш', price: 64, oldPrice: null, costPrice: 38, unit: 'уп', weightLabel: '2 листа', weighted: false, step: 1, minQty: 1, inStock: true, stock: 20, reserved: 0, minStock: 4, shelf: 'В-04', supplier: 'Пекарня №1', expiryDate: '2027-01-05', hit: false, isNew: false, image: './assets/products/p16.webp', emoji: '🫓', accent: '#FEF3C7', description: '2 листа, свежий без дрожжей.' },

  { id: 'p17', sku: 'MP-4001', barcode: '4607004004019', name: 'Куриная грудка охлаждённая', category: 'Мясо и птица', subcategory: 'Птица', price: 369, oldPrice: 410, costPrice: 265, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 18, reserved: 0, minStock: 4, shelf: 'Г-01', supplier: 'Мясной Дом', expiryDate: '2027-01-04', hit: true, isNew: false, image: './assets/products/p17.webp', emoji: '🍗', accent: '#FFE4E6', description: 'Филе без кожи, взвесим по факту.' },
  { id: 'p18', sku: 'MP-4002', barcode: '4607004004026', name: 'Фарш домашний говядина/свинина', category: 'Мясо и птица', subcategory: 'Фарш', price: 499, oldPrice: null, costPrice: 360, unit: 'кг', weightLabel: 'от 500 г', weighted: true, step: 0.5, minQty: 0.5, inStock: true, stock: 14, reserved: 0, minStock: 3, shelf: 'Г-02', supplier: 'Мясной Дом', expiryDate: '2027-01-03', hit: false, isNew: false, image: './assets/products/p18.webp', emoji: '🥩', accent: '#FEE2E2', description: 'Свежая прокрутка, без добавок.' },
  { id: 'p19', sku: 'MP-4003', barcode: '4607004004033', name: 'Сосиски молочные ГОСТ', category: 'Мясо и птица', subcategory: 'Колбасы и сосиски', price: 259, oldPrice: 299, costPrice: 180, unit: 'уп', weightLabel: '420 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 22, reserved: 0, minStock: 5, shelf: 'Г-03', supplier: 'Мясной Дом', expiryDate: '2027-01-15', hit: false, isNew: false, image: './assets/products/p19.webp', emoji: '🌭', accent: '#FFEDD5', description: 'Упаковка 420 г, нежные.' },
  { id: 'p20', sku: 'MP-4004', barcode: '4607004004040', name: 'Колбаса Докторская варёная', category: 'Мясо и птица', subcategory: 'Колбасы и сосиски', price: 540, oldPrice: null, costPrice: 385, unit: 'кг', weightLabel: 'от 300 г', weighted: true, step: 0.3, minQty: 0.3, inStock: true, stock: 10, reserved: 0, minStock: 3, shelf: 'Г-04', supplier: 'Мясной Дом', expiryDate: '2027-01-14', hit: false, isNew: false, image: './assets/products/p20.webp', emoji: '🥓', accent: '#FCE7F3', description: 'Нарежем или отрежем нужный вес.' },

  { id: 'p21', sku: 'MP-5001', barcode: '4607005005015', name: 'Спагетти из твёрдых сортов', category: 'Бакалея', subcategory: 'Макароны', price: 89, oldPrice: null, costPrice: 56, unit: 'шт', weightLabel: '450 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 45, reserved: 0, minStock: 10, shelf: 'Д-01', supplier: 'БакалеяОпт', expiryDate: '2028-06-01', hit: false, isNew: false, image: './assets/products/p21.webp', emoji: '🍝', accent: '#FFEDD5', description: '450 г, итальянская рецептура.' },
  { id: 'p22', sku: 'MP-5002', barcode: '4607005005022', name: 'Гречка ядрица отборная', category: 'Бакалея', subcategory: 'Крупы', price: 105, oldPrice: 125, costPrice: 68, unit: 'шт', weightLabel: '900 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 40, reserved: 0, minStock: 8, shelf: 'Д-02', supplier: 'БакалеяОпт', expiryDate: '2028-03-01', hit: false, isNew: false, image: './assets/products/p22.webp', emoji: '🌾', accent: '#F5E6D3', description: '900 г, чистая, быстро варится.' },
  { id: 'p23', sku: 'MP-5003', barcode: '4607005005039', name: 'Масло оливковое Extra Virgin', category: 'Бакалея', subcategory: 'Масла', price: 589, oldPrice: 679, costPrice: 410, unit: 'шт', weightLabel: '500 мл', weighted: false, step: 1, minQty: 1, inStock: true, stock: 14, reserved: 0, minStock: 3, shelf: 'Д-03', supplier: 'БакалеяОпт', expiryDate: '2028-01-01', hit: false, isNew: true, image: './assets/products/p23.webp', emoji: '🫒', accent: '#ECFCCB', description: '500 мл, первый холодный отжим.' },
  { id: 'p24', sku: 'MP-5004', barcode: '4607005005046', name: 'Кофе в зёрнах Арабика 100%', category: 'Бакалея', subcategory: 'Кофе и чай', price: 449, oldPrice: 520, costPrice: 310, unit: 'шт', weightLabel: '250 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 19, reserved: 0, minStock: 4, shelf: 'Д-04', supplier: 'КофеРост', expiryDate: '2027-12-01', hit: true, isNew: true, image: './assets/products/p24.webp', emoji: '☕', accent: '#E7E5E4', description: '250 г, средняя обжарка, мягкий вкус.' },

  { id: 'p25', sku: 'MP-6001', barcode: '4607006006011', name: 'Вода питьевая артезианская', category: 'Вода и напитки', subcategory: 'Вода', price: 49, oldPrice: null, costPrice: 24, unit: 'шт', weightLabel: '1.5 л', weighted: false, step: 1, minQty: 1, inStock: true, stock: 70, reserved: 0, minStock: 15, shelf: 'Е-01', supplier: 'АкваЛайн', expiryDate: '2028-01-01', hit: false, isNew: false, image: './assets/products/p25.webp', emoji: '💧', accent: '#E0F2FE', description: '1.5 л, без газа, мягкая.' },
  { id: 'p26', sku: 'MP-6002', barcode: '4607006006028', name: 'Сок апельсиновый 100%', category: 'Вода и напитки', subcategory: 'Соки и морсы', price: 169, oldPrice: 195, costPrice: 112, unit: 'шт', weightLabel: '1 л', weighted: false, step: 1, minQty: 1, inStock: true, stock: 26, reserved: 0, minStock: 6, shelf: 'Е-02', supplier: 'АкваЛайн', expiryDate: '2027-09-01', hit: true, isNew: false, image: './assets/products/p26.webp', emoji: '🍊', accent: '#FFEDD5', description: '1 л, с мякотью, без сахара.' },
  { id: 'p27', sku: 'MP-6003', barcode: '4607006006035', name: 'Морс клюквенный домашний', category: 'Вода и напитки', subcategory: 'Соки и морсы', price: 145, oldPrice: null, costPrice: 92, unit: 'шт', weightLabel: '1 л', weighted: false, step: 1, minQty: 1, inStock: true, stock: 18, reserved: 0, minStock: 4, shelf: 'Е-03', supplier: 'АкваЛайн', expiryDate: '2027-04-01', hit: false, isNew: true, image: './assets/products/p27.webp', emoji: '🧃', accent: '#FCE7F3', description: '1 л, из северных ягод.' },

  { id: 'p28', sku: 'MP-7001', barcode: '4607007007017', name: 'Шоколад тёмный 70% какао', category: 'Сладости', subcategory: 'Шоколад', price: 139, oldPrice: 169, costPrice: 88, unit: 'шт', weightLabel: '90 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 32, reserved: 0, minStock: 6, shelf: 'Ж-01', supplier: 'КондитерПро', expiryDate: '2027-11-01', hit: false, isNew: false, image: './assets/products/p28.webp', emoji: '🍫', accent: '#F5E6D3', description: 'Плитка 90 г, насыщенный вкус.' },
  { id: 'p29', sku: 'MP-7002', barcode: '4607007007024', name: 'Печенье овсяное с шоколадом', category: 'Сладости', subcategory: 'Печенье', price: 119, oldPrice: null, costPrice: 74, unit: 'уп', weightLabel: '250 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 24, reserved: 0, minStock: 5, shelf: 'Ж-02', supplier: 'КондитерПро', expiryDate: '2027-05-01', hit: false, isNew: false, image: './assets/products/p29.webp', emoji: '🍪', accent: '#FEF3C7', description: '250 г, мягкое, к чаю.' },
  { id: 'p30', sku: 'MP-7003', barcode: '4607007007031', name: 'Мороженое пломбир ванильный', category: 'Замороженные продукты', subcategory: 'Мороженое', price: 279, oldPrice: 319, costPrice: 185, unit: 'шт', weightLabel: '450 г', weighted: false, step: 1, minQty: 1, inStock: true, stock: 16, reserved: 0, minStock: 4, shelf: 'З-01', supplier: 'ХолодПро', expiryDate: '2027-08-01', hit: true, isNew: false, image: './assets/products/p30.webp', emoji: '🍨', accent: '#E0F2FE', description: 'Ведёрко 450 г, доставляем в термопакете.' }
];

export const SEED_PICKERS = [
  { id: 'pk1', name: 'Марина Иванова', phone: '+7 (999) 401-10-10', active: true, onShift: true, completedCount: 12 },
  { id: 'pk2', name: 'Оксана Соколова', phone: '+7 (999) 402-20-20', active: true, onShift: false, completedCount: 9 }
];

export const SEED_COURIERS = [
  { id: 'c1', name: 'Алексей Смирнов', phone: '+7 (999) 111-22-33', transport: 'Велосипед', status: 'available', onShift: true, completedCount: 18, totalCollected: 24650, selfRegistered: false },
  { id: 'c2', name: 'Дмитрий Волков', phone: '+7 (999) 222-33-44', transport: 'Авто', status: 'available', onShift: true, completedCount: 14, totalCollected: 19820, selfRegistered: false },
  { id: 'c3', name: 'Сергей Козлов', phone: '+7 (999) 333-44-55', transport: 'Самокат', status: 'offline', onShift: false, completedCount: 9, totalCollected: 11240, selfRegistered: false }
];

// Map legacy category names to canonical 14-category names
export function normalizeCategoryName(catName) {
  if (!catName) return 'Бакалея';
  const c = String(catName).trim();
  if (c === 'Молочное и сыры') return 'Молоко, яйца и сыры';
  if (c === 'Напитки') return 'Вода и напитки';
  if (c === 'Сладости и снеки') return 'Сладости';
  return c;
}

// Backwards-compatible photo resolver: fixes broken Unsplash p1/p11 & upgrades default seed images to local WebP
export function resolveProductImage(product) {
  if (!product) return './assets/brand/icon-192.png';
  const img = String(product.image || '').trim();
  if (img.startsWith('data:image/') || img.startsWith('./assets/')) return img;
  // Upgrade old seed Unsplash URLs (especially broken p1 tomatoes & wrong p11 sour cream) to audited local WebP
  if (/^p([1-9]|[12]\d|30)$/.test(product.id) && (!img || img.includes('images.unsplash.com'))) {
    return `./assets/products/${product.id}.webp`;
  }
  return img || './assets/brand/icon-192.png';
}

// Enrich legacy Firestore product docs non-destructively in memory
export function enrichProduct(raw) {
  const seed = SEED_PRODUCTS.find((s) => s.id === raw.id) || {};
  const category = normalizeCategoryName(raw.category || seed.category);
  const stock = Number.isFinite(Number(raw.stock)) ? Number(raw.stock) : (raw.inStock === false ? 0 : (seed.stock ?? 20));
  const reserved = Number.isFinite(Number(raw.reserved)) ? Number(raw.reserved) : 0;
  return {
    ...seed,
    ...raw,
    category,
    subcategory: raw.subcategory || seed.subcategory || '',
    sku: raw.sku || seed.sku || `MP-${String(raw.id || '').toUpperCase().slice(-4)}`,
    barcode: raw.barcode || seed.barcode || '',
    costPrice: Number.isFinite(Number(raw.costPrice)) ? Number(raw.costPrice) : (seed.costPrice ?? Math.round((raw.price || 100) * 0.68)),
    stock,
    reserved,
    availableStock: Math.max(0, Math.round((stock - reserved) * 100) / 100),
    minStock: Number.isFinite(Number(raw.minStock)) ? Number(raw.minStock) : (seed.minStock ?? 5),
    shelf: raw.shelf || seed.shelf || 'А-01',
    supplier: raw.supplier || seed.supplier || '',
    expiryDate: raw.expiryDate || seed.expiryDate || '',
    weightLabel: (raw.weighted ?? seed.weighted) ? 'от 300 г · шаг 100 г' : (raw.weightLabel || seed.weightLabel || `1 ${raw.unit || 'шт'}`),
    step: (raw.weighted ?? seed.weighted) ? 0.1 : (raw.step || 1),
    minQty: (raw.weighted ?? seed.weighted) ? 0.3 : (raw.minQty || 1),
    isNew: Boolean(raw.isNew ?? seed.isNew),
    image: resolveProductImage(raw)
  };
}
