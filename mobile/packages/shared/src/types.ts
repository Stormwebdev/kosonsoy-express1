export type LatLng = { lat: number; lng: number };
export type Role = 'customer' | 'courier' | 'admin';
export type ApiConfig = {
  supabaseUrl: string | null; supabasePublishableKey: string | null; vapidPublicKey: string | null;
  features: { googleAuth: boolean; sms: boolean; push: boolean; payme: boolean };
  deliveryArea: { bbox: { minLat: number; minLng: number; maxLat: number; maxLng: number }; center: LatLng };
};
export type Category = { id: string; name: string; icon: string | null; description: string | null; isActive: boolean; sort: number };
export type Restaurant = {
  id: number; name: string; categoryId: string; typeLabel: string | null; rating: number | null; reviewsCount: number; deliveryTime: string | null;
  discountLabel: string | null; imageUrl: string | null; isFeatured: boolean; isActive: boolean;
};
export type Product = {
  id: number; restaurantId: number; categoryId: string; name: string; description: string | null; price: number; oldPrice: number | null;
  imageUrl: string | null; rating: number | null; isAvailable: boolean; isActive: boolean;
};
export type Catalog = { categories: Category[]; restaurants: Restaurant[]; products: Product[] };
export type OrderItem = { id: number; name: string; price: number; qty: number };
export type Order = {
  id: string; publicId: string; status: string; createdAt: string; updatedAt?: string; address: string; items: OrderItem[]; total: number;
  paymentMethod: string; paymentStatus: string; location: LatLng | null; deliveryPin: string | null;
  timeline?: { status: string; at: string }[]; courier?: { firstName: string; vehicleType: string } | null;
  courierLocation?: (LatLng & { at: string }) | null; payment?: { url: string };
};
export type AdminOrder = {
  id: string; status: string; createdAt: string; address: string; note: string; customerName: string; phone: string; items: OrderItem[]; total: number;
  paymentMethod: string; paymentStatus: string; courierId: string | null; courierName: string | null; pinAttempts: number;
};
export type Assignment = { id: number; status: string; courierName: string; courierId: string; rejectReason: string | null; earning: number };
export type AdminOrderDetail = AdminOrder & {
  location: LatLng | null; courierLocation: (LatLng & { at: string }) | null; assignments: Assignment[];
  events: { id: number; actorType: string; event: string; fromStatus: string | null; toStatus: string | null; createdAt: string; meta: any }[];
};
export type NoticeItem = { id: number; orderId: string | null; publicId?: string | null; event: string; title: string; body: string; read: boolean; createdAt: string };
export type Profile = {
  id: string; email: string | null; firstName: string | null; lastName: string | null; phone: string | null; phoneVerified: boolean; avatarUrl: string | null;
  roles?: { courier: string | null; admin: boolean };
};
export type Address = { id: number; label: 'home' | 'work' | 'other'; title: string | null; address: string; note: string; lat: number; lng: number; isDefault: boolean };
export type Courier = {
  id: string; email: string; kind: string; status: 'pending' | 'approved' | 'blocked'; firstName: string; lastName: string; phone: string; vehicleType: string;
  avatarUrl: string | null; isOnline: boolean; blockedReason: string | null; activeOrderId?: string | null; createdAt: string;
};
export type LiveCourier = {
  id: string; name: string; phone: string; vehicleType: string; isOnline: boolean; avatarUrl: string | null; activeOrderId: string | null; busy: boolean;
  location: (LatLng & { at: string }) | null; gpsAgeSec: number | null; gpsStale: boolean; gpsState: 'active' | 'no_signal' | 'off' | 'denied' | 'unavailable';
};
export type LiveOrder = { id: string; status: string; address: string; total: number; createdAt: string; courierId: string | null; location: LatLng | null };
export type NavRoute = {
  source: 'osrm' | 'straight'; distanceM: number; durationS: number; geometry: [number, number][];
  steps: { text: string; street: string | null; lat: number; lng: number; modifier: string | null; type: string }[];
};
