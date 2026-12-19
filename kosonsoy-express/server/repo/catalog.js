// Katalog: kategoriyalar, restoran/do'konlar, mahsulotlar.
const mapCategory = r => ({ id: r.id, name: r.name, icon: r.icon, description: r.description, sort: r.sort, isActive: r.is_active });
const mapRestaurant = r => ({
  id: r.id, name: r.name, categoryId: r.category_id, typeLabel: r.type_label, rating: r.rating, reviewsCount: r.reviews_count,
  deliveryTime: r.delivery_time, discountLabel: r.discount_label, imageUrl: r.image_url, logo: r.logo,
  isFeatured: r.is_featured, isActive: r.is_active, sort: r.sort,
});
const mapProduct = r => ({
  id: r.id, restaurantId: r.restaurant_id, categoryId: r.category_id, name: r.name, description: r.description,
  price: r.price, oldPrice: r.old_price, imageUrl: r.image_url, rating: r.rating, isAvailable: r.is_available,
  isActive: r.is_active, sort: r.sort,
});

export async function getCatalog(db, { includeInactive = false } = {}) {
  const act = includeInactive ? '' : 'where is_active';
  const [c, r, p] = await Promise.all([
    db.query(`select * from public.categories ${act} order by sort, id`),
    db.query(`select * from public.restaurants ${act} order by sort, id`),
    db.query(`select * from public.products ${includeInactive ? '' : 'where is_active and restaurant_id in (select id from public.restaurants where is_active)'} order by sort, id`),
  ]);
  return { categories: c.rows.map(mapCategory), restaurants: r.rows.map(mapRestaurant), products: p.rows.map(mapProduct) };
}

/** Buyurtma narxini hisoblash uchun: faol mahsulotlar (faol restoranlarda). */
export async function productsById(db) {
  const { rows } = await db.query(
    `select p.* from public.products p join public.restaurants r on r.id = p.restaurant_id where p.is_active and r.is_active`);
  return new Map(rows.map(r => [r.id, mapProduct(r)]));
}

const pick = (obj, map) => {
  const cols = [], vals = [];
  for (const [k, col] of Object.entries(map)) if (obj[k] !== undefined) { cols.push(col); vals.push(obj[k]); }
  return { cols, vals };
};
const PRODUCT_FIELDS = { restaurantId: 'restaurant_id', categoryId: 'category_id', name: 'name', description: 'description', price: 'price', oldPrice: 'old_price', imageUrl: 'image_url', rating: 'rating', isAvailable: 'is_available', isActive: 'is_active', sort: 'sort' };
const RESTAURANT_FIELDS = { name: 'name', categoryId: 'category_id', typeLabel: 'type_label', rating: 'rating', reviewsCount: 'reviews_count', deliveryTime: 'delivery_time', discountLabel: 'discount_label', imageUrl: 'image_url', logo: 'logo', isFeatured: 'is_featured', isActive: 'is_active', sort: 'sort' };
const CATEGORY_FIELDS = { id: 'id', name: 'name', icon: 'icon', description: 'description', sort: 'sort', isActive: 'is_active' };

async function insertRow(db, table, fields, data, mapper) {
  const { cols, vals } = pick(data, fields);
  const { rows } = await db.query(`insert into public.${table} (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning *`, vals);
  return mapper(rows[0]);
}
async function updateRow(db, table, fields, id, data, mapper, { touch = true } = {}) {
  const { cols, vals } = pick(data, fields);
  if (!cols.length) throw Object.assign(new Error('O‘zgartirish uchun maydon yo‘q.'), { status: 400 });
  const sets = cols.map((c, i) => `${c} = $${i + 2}`);
  if (touch) sets.push('updated_at = now()');
  const { rows } = await db.query(`update public.${table} set ${sets.join(', ')} where id = $1 returning *`, [id, ...vals]);
  return rows[0] ? mapper(rows[0]) : null;
}

export const createProduct = (db, d) => insertRow(db, 'products', PRODUCT_FIELDS, d, mapProduct);
export const updateProduct = (db, id, d) => updateRow(db, 'products', PRODUCT_FIELDS, id, d, mapProduct);
export const createRestaurant = (db, d) => insertRow(db, 'restaurants', RESTAURANT_FIELDS, d, mapRestaurant);
export const updateRestaurant = (db, id, d) => updateRow(db, 'restaurants', RESTAURANT_FIELDS, id, d, mapRestaurant);
export const createCategory = (db, d) => insertRow(db, 'categories', CATEGORY_FIELDS, d, mapCategory);
export const updateCategory = (db, id, d) => updateRow(db, 'categories', CATEGORY_FIELDS, id, d, mapCategory, { touch: false });
