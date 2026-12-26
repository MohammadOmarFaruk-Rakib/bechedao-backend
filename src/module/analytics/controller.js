import {
  getAdminAnalytics,
  getListingsAnalytics,
  getOrdersAnalytics,
  getRevenueAnalytics,
  getSellerAnalytics,
  getUserAnalytics,
} from "./model.js";

export async function userAnalytics(req, res) {
  const data = await getUserAnalytics(req.user.id);
  res.json({ success: true, data });
}

export async function sellerAnalytics(req, res) {
  const data = await getSellerAnalytics(req.user.id);
  res.json({ success: true, data });
}

export async function adminAnalytics(_req, res) {
  const data = await getAdminAnalytics();
  res.json({ success: true, data });
}

export async function listingsAnalytics(_req, res) {
  const data = await getListingsAnalytics();
  res.json({ success: true, data });
}

export async function ordersAnalytics(_req, res) {
  const data = await getOrdersAnalytics();
  res.json({ success: true, data });
}

export async function revenueAnalytics(_req, res) {
  const data = await getRevenueAnalytics();
  res.json({ success: true, data });
}
