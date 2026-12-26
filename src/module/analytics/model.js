import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";
import { PUBLIC_LISTING_STATUSES } from "../../config/constants.js";

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function monthKeys(count = 12, now = new Date()) {
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

export function monthRangeStart(count = 12, now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1), 1));
}

export function fillMonths(rows, keys, fields = ["count"]) {
  const map = new Map((rows || []).map((row) => [row._id, row]));
  return keys.map((month) => {
    const row = map.get(month) || {};
    const entry = { month };
    for (const field of fields) entry[field] = round2(row[field]);
    return entry;
  });
}

function statusCounts(rows) {
  const result = {};
  for (const row of rows || []) result[row._id || "unknown"] = row.count || 0;
  return result;
}

/* --------------------------------- User --------------------------------- */

export async function getUserAnalytics(userId) {
  const uid = toId(userId);
  const start = monthRangeStart(12);

  const [ordersResult] = await collection("orders")
    .aggregate([
      { $match: { buyerId: uid } },
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          spent: [
            { $match: { paymentStatus: "paid" } },
            { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
          ],
          active: [{ $match: { active: true } }, { $count: "count" }],
          monthly: [
            { $match: { paymentStatus: "paid", paidAt: { $gte: start } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
                spent: { $sum: "$amount" },
                orders: { $sum: 1 },
              },
            },
          ],
          recent: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 5 },
            {
              $project: {
                orderNumber: 1,
                status: 1,
                paymentStatus: 1,
                amount: 1,
                currency: 1,
                listingTitle: "$listingSnapshot.title",
                listingImage: "$listingSnapshot.image",
                sellerName: "$sellerSnapshot.name",
                createdAt: 1,
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const [unread, reviewCount, wishlistCount] = await Promise.all([
    collection("notifications").countDocuments({ userId: uid, isRead: false }),
    collection("reviews").countDocuments({ reviewerId: uid }),
    collection("user")
      .aggregate([
        { $match: { _id: uid } },
        {
          $project: {
            count: { $size: { $ifNull: ["$wishlist", []] } },
          },
        },
      ])
      .toArray(),
  ]);

  const spentRow = ordersResult?.spent?.[0] || {};
  return {
    totalOrders: ordersResult?.total?.[0]?.count || 0,
    activeOrders: ordersResult?.active?.[0]?.count || 0,
    totalSpent: round2(spentRow.total),
    paidOrders: spentRow.count || 0,
    ordersByStatus: statusCounts(ordersResult?.byStatus),
    spendingByMonth: fillMonths(ordersResult?.monthly, monthKeys(12), ["spent", "orders"]),
    recentOrders: ordersResult?.recent || [],
    unreadNotifications: unread,
    reviewsWritten: reviewCount,
    wishlistCount: wishlistCount?.[0]?.count || 0,
  };
}

/* -------------------------------- Seller -------------------------------- */

export async function getSellerAnalytics(sellerId) {
  const sid = toId(sellerId);
  const start = monthRangeStart(12);

  const [[ordersResult], [listingsResult], reviewsResult, unread] = await Promise.all([
    collection("orders")
      .aggregate([
        { $match: { sellerId: sid } },
        {
          $facet: {
            total: [{ $count: "count" }],
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            sales: [
              { $match: { paymentStatus: "paid" } },
              {
                $group: {
                  _id: null,
                  total: { $sum: "$amount" },
                  count: { $sum: 1 },
                },
              },
            ],
            pending: [
              { $match: { status: "pending", paymentStatus: "unpaid" } },
              { $count: "count" },
            ],
            toShip: [
              { $match: { status: "confirmed" } },
              { $count: "count" },
            ],
            monthly: [
              { $match: { paymentStatus: "paid", paidAt: { $gte: start } } },
              {
                $group: {
                  _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
                  revenue: { $sum: "$amount" },
                  sales: { $sum: 1 },
                },
              },
            ],
            recent: [
              { $sort: { createdAt: -1, _id: -1 } },
              { $limit: 5 },
              {
                $project: {
                  orderNumber: 1,
                  status: 1,
                  paymentStatus: 1,
                  amount: 1,
                  currency: 1,
                  listingTitle: "$listingSnapshot.title",
                  listingImage: "$listingSnapshot.image",
                  buyerName: "$buyerSnapshot.name",
                  createdAt: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    collection("listings")
      .aggregate([
        { $match: { sellerId: sid } },
        {
          $facet: {
            total: [{ $count: "count" }],
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            views: [{ $group: { _id: null, total: { $sum: "$views" } } }],
            top: [
              { $sort: { views: -1, createdAt: -1 } },
              { $limit: 5 },
              {
                $project: {
                  title: 1,
                  price: 1,
                  status: 1,
                  views: 1,
                  images: { $slice: ["$images", 1] },
                  createdAt: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    collection("reviews")
      .aggregate([
        { $match: { sellerId: sid } },
        {
          $group: {
            _id: null,
            average: { $avg: "$rating" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    collection("notifications").countDocuments({ userId: sid, isRead: false }),
  ]);

  const salesRow = ordersResult?.sales?.[0] || {};
  const listingsByStatus = statusCounts(listingsResult?.byStatus);
  const reviewsRow = reviewsResult?.[0] || {};

  return {
    listings: {
      total: listingsResult?.total?.[0]?.count || 0,
      byStatus: listingsByStatus,
      approved:
        (listingsByStatus.approved || 0) + (listingsByStatus.active || 0),
      pending: listingsByStatus.pending || 0,
      rejected: listingsByStatus.rejected || 0,
      sold: listingsByStatus.sold || 0,
      totalViews: listingsResult?.views?.[0]?.total || 0,
      topViewed: (listingsResult?.top || []).map((item) => ({
        ...item,
        _id: String(item._id),
        createdAt: item.createdAt ? new Date(item.createdAt) : null,
      })),
    },
    orders: {
      total: ordersResult?.total?.[0]?.count || 0,
      byStatus: statusCounts(ordersResult?.byStatus),
      awaitingPayment: ordersResult?.pending?.[0]?.count || 0,
      toShip: ordersResult?.toShip?.[0]?.count || 0,
    },
    sales: {
      totalSales: salesRow.count || 0,
      totalRevenue: round2(salesRow.total),
      averageOrderValue: salesRow.count
        ? round2((Number(salesRow.total) || 0) / salesRow.count)
        : 0,
    },
    rating: {
      average: round2(reviewsRow.average),
      count: reviewsRow.count || 0,
    },
    revenueByMonth: fillMonths(ordersResult?.monthly, monthKeys(12), ["revenue", "sales"]),
    recentOrders: ordersResult?.recent || [],
    unreadNotifications: unread,
  };
}

/* -------------------------------- Admin --------------------------------- */

export async function getAdminAnalytics() {
  const start = monthRangeStart(12);
  const keys = monthKeys(12);

  const [
    [usersResult],
    [listingsResult],
    [ordersResult],
    [paymentsResult],
    reviewsResult,
    categoriesCount,
    orderTrend,
    revenueTrend,
    pendingApplications,
  ] = await Promise.all([
    collection("user")
      .aggregate([
        {
          $facet: {
            total: [{ $count: "count" }],
            byRole: [{ $group: { _id: "$role", count: { $sum: 1 } } }],
            sellers: [
              { $match: { role: "seller" } },
              { $group: { _id: "$sellerStatus", count: { $sum: 1 } } },
            ],
            banned: [{ $match: { isBanned: true } }, { $count: "count" }],
            recent: [
              { $sort: { createdAt: -1, _id: -1 } },
              { $limit: 5 },
              {
                $project: {
                  name: 1,
                  email: 1,
                  image: 1,
                  role: 1,
                  sellerStatus: 1,
                  isBanned: 1,
                  createdAt: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    collection("listings")
      .aggregate([
        {
          $facet: {
            total: [{ $count: "count" }],
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            pending: [{ $match: { status: "pending" } }, { $count: "count" }],
            featured: [{ $match: { isFeatured: true } }, { $count: "count" }],
          },
        },
      ])
      .toArray(),
    collection("orders")
      .aggregate([
        {
          $facet: {
            total: [{ $count: "count" }],
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            byPaymentStatus: [{ $group: { _id: "$paymentStatus", count: { $sum: 1 } } }],
            active: [{ $match: { active: true } }, { $count: "count" }],
            recent: [
              { $sort: { createdAt: -1, _id: -1 } },
              { $limit: 5 },
              {
                $project: {
                  orderNumber: 1,
                  status: 1,
                  paymentStatus: 1,
                  amount: 1,
                  currency: 1,
                  listingTitle: "$listingSnapshot.title",
                  listingImage: "$listingSnapshot.image",
                  buyerName: "$buyerSnapshot.name",
                  sellerName: "$sellerSnapshot.name",
                  createdAt: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    collection("payments")
      .aggregate([
        {
          $facet: {
            gross: [
              { $match: { status: { $in: ["paid", "refunded"] } } },
              { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
            ],
            refunded: [
              { $match: { status: "refunded" } },
              { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
            ],
            paidCount: [{ $match: { status: "paid" } }, { $count: "count" }],
          },
        },
      ])
      .toArray(),
    collection("reviews")
      .aggregate([
        {
          $group: {
            _id: null,
            average: { $avg: "$rating" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    collection("categories").countDocuments({}),
    collection("orders")
      .aggregate([
        { $match: { createdAt: { $gte: start } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            orders: { $sum: 1 },
            paidOrders: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
            },
            revenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
          },
        },
      ])
      .toArray(),
    collection("payments")
      .aggregate([
        {
          $match: {
            status: { $in: ["paid", "refunded"] },
            paidAt: { $gte: start },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
            revenue: { $sum: "$amount" },
            transactions: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    collection("sellerApplications").countDocuments({ status: "pending" }),
  ]);

  const usersByRole = statusCounts(usersResult?.byRole);
  const listingsByStatus = statusCounts(listingsResult?.byStatus);
  const ordersByStatus = statusCounts(ordersResult?.byStatus);
  const ordersByPaymentStatus = statusCounts(ordersResult?.byPaymentStatus);
  const gross = paymentsResult?.gross?.[0] || {};
  const refunded = paymentsResult?.refunded?.[0] || {};

  const revenueByMonthMap = new Map((revenueTrend || []).map((row) => [row._id, row]));
  const orderByMonthMap = new Map((orderTrend || []).map((row) => [row._id, row]));
  const monthlyTrend = keys.map((month) => ({
    month,
    revenue: round2(revenueByMonthMap.get(month)?.revenue),
    transactions: revenueByMonthMap.get(month)?.transactions || 0,
    orders: orderByMonthMap.get(month)?.orders || 0,
    paidOrders: orderByMonthMap.get(month)?.paidOrders || 0,
  }));

  return {
    users: {
      total: usersResult?.total?.[0]?.count || 0,
      buyers: usersByRole.user || 0,
      sellers: usersByRole.seller || 0,
      admins: usersByRole.admin || 0,
      sellersByStatus: statusCounts(usersResult?.sellers),
      banned: usersResult?.banned?.[0]?.count || 0,
      pendingApplications,
      recent: usersResult?.recent || [],
    },
    listings: {
      total: listingsResult?.total?.[0]?.count || 0,
      byStatus: listingsByStatus,
      pending: listingsResult?.pending?.[0]?.count || 0,
      featured: listingsResult?.featured?.[0]?.count || 0,
    },
    orders: {
      total: ordersResult?.total?.[0]?.count || 0,
      byStatus: ordersByStatus,
      byPaymentStatus: ordersByPaymentStatus,
      active: ordersResult?.active?.[0]?.count || 0,
      recent: ordersResult?.recent || [],
    },
    revenue: {
      gross: round2(gross.total),
      refunded: round2(refunded.total),
      net: round2((Number(gross.total) || 0) - (Number(refunded.total) || 0)),
      transactions: gross.count || 0,
      paidTransactions: paymentsResult?.paidCount?.[0]?.count || 0,
      refundedTransactions: refunded.count || 0,
    },
    reviews: {
      count: reviewsResult?.[0]?.count || 0,
      average: round2(reviewsResult?.[0]?.average),
    },
    categoriesCount,
    monthlyTrend,
  };
}

/* --------------------------- Listings analytics -------------------------- */

export async function getListingsAnalytics() {
  const start = monthRangeStart(12);
  const keys = monthKeys(12);

  const [result] = await collection("listings")
    .aggregate([
      {
        $facet: {
          byCategory: [
            {
              $group: {
                _id: "$categoryId",
                count: { $sum: 1 },
                approved: {
                  $sum: { $cond: [{ $in: ["$status", PUBLIC_LISTING_STATUSES] }, 1, 0] },
                },
                pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
                sold: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
                totalValue: { $sum: "$price" },
                averagePrice: { $avg: "$price" },
              },
            },
            {
              $lookup: {
                from: "categories",
                localField: "_id",
                foreignField: "_id",
                as: "category",
              },
            },
            { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                categoryId: "$_id",
                categoryName: { $ifNull: ["$category.name", "Uncategorised"] },
                count: 1,
                approved: 1,
                pending: 1,
                rejected: 1,
                sold: 1,
                totalValue: 1,
                averagePrice: 1,
              },
            },
            { $sort: { count: -1, categoryName: 1 } },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byCondition: [{ $group: { _id: "$condition", count: { $sum: 1 } } }],
          priceStats: [
            {
              $group: {
                _id: null,
                averagePrice: { $avg: "$price" },
                minPrice: { $min: "$price" },
                maxPrice: { $max: "$price" },
                totalViews: { $sum: "$views" },
              },
            },
          ],
          topViewed: [
            { $match: { status: { $in: PUBLIC_LISTING_STATUSES } } },
            { $sort: { views: -1, createdAt: -1 } },
            { $limit: 5 },
            {
              $project: {
                title: 1,
                price: 1,
                views: 1,
                images: { $slice: ["$images", 1] },
                categoryId: 1,
                createdAt: 1,
              },
            },
          ],
          monthly: [
            { $match: { createdAt: { $gte: start } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
                listed: { $sum: 1 },
                approved: {
                  $sum: { $cond: [{ $in: ["$status", PUBLIC_LISTING_STATUSES] }, 1, 0] },
                },
                sold: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  return {
    byCategory: (result?.byCategory || []).map((row) => ({
      categoryId: row.categoryId ? String(row.categoryId) : null,
      categoryName: row.categoryName,
      count: row.count,
      approved: row.approved || 0,
      pending: row.pending || 0,
      rejected: row.rejected || 0,
      sold: row.sold || 0,
      totalValue: round2(row.totalValue),
      averagePrice: round2(row.averagePrice),
    })),
    byStatus: statusCounts(result?.byStatus),
    byCondition: statusCounts(result?.byCondition),
    priceStats: {
      averagePrice: round2(result?.priceStats?.[0]?.averagePrice),
      minPrice: round2(result?.priceStats?.[0]?.minPrice),
      maxPrice: round2(result?.priceStats?.[0]?.maxPrice),
      totalViews: result?.priceStats?.[0]?.totalViews || 0,
    },
    topViewed: result?.topViewed || [],
    monthly: fillMonths(result?.monthly, keys, ["listed", "approved", "sold"]),
  };
}

/* ---------------------------- Orders analytics --------------------------- */

export async function getOrdersAnalytics() {
  const start = monthRangeStart(12);
  const keys = monthKeys(12);

  const [result] = await collection("orders")
    .aggregate([
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byPaymentStatus: [{ $group: { _id: "$paymentStatus", count: { $sum: 1 } } }],
          totals: [
            {
              $group: {
                _id: null,
                paidOrders: {
                  $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
                },
                paidRevenue: {
                  $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] },
                },
                refundedOrders: {
                  $sum: { $cond: [{ $eq: ["$paymentStatus", "refunded"] }, 1, 0] },
                },
                deliveredOrders: {
                  $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] },
                },
                cancelledOrders: {
                  $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
                },
              },
            },
          ],
          monthly: [
            { $match: { createdAt: { $gte: start } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
                orders: { $sum: 1 },
                paidOrders: {
                  $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
                },
                revenue: {
                  $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] },
                },
              },
            },
          ],
          topBuyers: [
            { $match: { paymentStatus: "paid" } },
            {
              $group: {
                _id: "$buyerId",
                orders: { $sum: 1 },
                spent: { $sum: "$amount" },
              },
            },
            { $sort: { spent: -1 } },
            { $limit: 5 },
            {
              $lookup: {
                from: "user",
                localField: "_id",
                foreignField: "_id",
                as: "buyer",
              },
            },
            { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                buyerId: "$_id",
                name: "$buyer.name",
                email: "$buyer.email",
                image: "$buyer.image",
                orders: 1,
                spent: 1,
              },
            },
          ],
          topSellers: [
            { $match: { paymentStatus: "paid" } },
            {
              $group: {
                _id: "$sellerId",
                orders: { $sum: 1 },
                revenue: { $sum: "$amount" },
              },
            },
            { $sort: { revenue: -1 } },
            { $limit: 5 },
            {
              $lookup: {
                from: "user",
                localField: "_id",
                foreignField: "_id",
                as: "seller",
              },
            },
            { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                sellerId: "$_id",
                name: "$seller.name",
                businessName: "$seller.businessName",
                image: "$seller.image",
                orders: 1,
                revenue: 1,
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const totals = result?.totals?.[0] || {};
  const paidOrders = totals.paidOrders || 0;
  const totalOrders = result?.total?.[0]?.count || 0;

  return {
    totalOrders,
    byStatus: statusCounts(result?.byStatus),
    byPaymentStatus: statusCounts(result?.byPaymentStatus),
    paidOrders,
    paidRevenue: round2(totals.paidRevenue),
    averageOrderValue: paidOrders
      ? round2((Number(totals.paidRevenue) || 0) / paidOrders)
      : 0,
    paidRate: totalOrders ? round2((paidOrders / totalOrders) * 100) : 0,
    deliveredRate: paidOrders
      ? round2(((totals.deliveredOrders || 0) / paidOrders) * 100)
      : 0,
    cancellationRate: totalOrders
      ? round2(((totals.cancelledOrders || 0) / totalOrders) * 100)
      : 0,
    refundedOrders: totals.refundedOrders || 0,
    monthly: fillMonths(result?.monthly, keys, ["orders", "paidOrders", "revenue"]),
    topBuyers: (result?.topBuyers || []).map((row) => ({
      ...row,
      buyerId: String(row.buyerId),
      spent: round2(row.spent),
    })),
    topSellers: (result?.topSellers || []).map((row) => ({
      ...row,
      sellerId: String(row.sellerId),
      revenue: round2(row.revenue),
    })),
  };
}

/* ---------------------------- Revenue analytics -------------------------- */

export async function getRevenueAnalytics() {
  const start = monthRangeStart(12);
  const keys = monthKeys(12);

  const [result] = await collection("payments")
    .aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                gross: {
                  $sum: { $cond: [{ $in: ["$status", ["paid", "refunded"]] }, "$amount", 0] },
                },
                refunded: {
                  $sum: { $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0] },
                },
                paidNow: {
                  $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0] },
                },
                paidCount: {
                  $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] },
                },
                refundedCount: {
                  $sum: { $cond: [{ $eq: ["$status", "refunded"] }, 1, 0] },
                },
                pendingCount: {
                  $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
                },
                failedCount: {
                  $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] },
                },
              },
            },
          ],
          monthly: [
            {
              $match: {
                status: { $in: ["paid", "refunded"] },
                paidAt: { $gte: start },
              },
            },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
                revenue: { $sum: "$amount" },
                refunds: {
                  $sum: { $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0] },
                },
                transactions: { $sum: 1 },
              },
            },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } }],
        },
      },
    ])
    .toArray();

  const [categoryResult, sellerResult, refunds] = await Promise.all([
    collection("orders")
      .aggregate([
        { $match: { paymentStatus: { $in: ["paid", "refunded"] } } },
        {
          $lookup: {
            from: "listings",
            localField: "listingId",
            foreignField: "_id",
            as: "listing",
          },
        },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: "categories",
            localField: "listing.categoryId",
            foreignField: "_id",
            as: "category",
          },
        },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: { $ifNull: ["$category.name", "$listingSnapshot.categoryName"] },
            revenue: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { revenue: -1 } },
        {
          $project: {
            categoryName: { $ifNull: ["$_id", "Uncategorised"] },
            revenue: { $round: ["$revenue", 2] },
            orders: 1,
          },
        },
      ])
      .toArray(),
    collection("payments")
      .aggregate([
        { $match: { status: { $in: ["paid", "refunded"] } } },
        {
          $group: {
            _id: "$sellerId",
            revenue: {
              $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0] },
            },
            gross: { $sum: "$amount" },
            transactions: { $sum: 1 },
            refunded: {
              $sum: { $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0] },
            },
          },
        },
        { $sort: { gross: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "user",
            localField: "_id",
            foreignField: "_id",
            as: "seller",
          },
        },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            sellerId: "$_id",
            name: "$seller.name",
            businessName: "$seller.businessName",
            image: "$seller.image",
            revenue: { $round: ["$revenue", 2] },
            gross: { $round: ["$gross", 2] },
            refunded: { $round: ["$refunded", 2] },
            transactions: 1,
          },
        },
      ])
      .toArray(),
    collection("payments")
      .find(
        { status: "refunded" },
        {
          projection: {
            orderNumber: 1,
            listingTitle: 1,
            amount: 1,
            refundReason: 1,
            refundedAt: 1,
            refundId: 1,
          },
        },
      )
      .sort({ refundedAt: -1 })
      .limit(10)
      .toArray(),
  ]);

  const t = result?.totals?.[0] || {};
  const gross = round2(t.gross);
  const refunded = round2(t.refunded);
  const paidNow = round2(t.paidNow);

  return {
    totals: {
      gross,
      refunded,
      net: round2(gross - refunded),
      paidNow,
      paidTransactions: t.paidCount || 0,
      refundedTransactions: t.refundedCount || 0,
      pendingTransactions: t.pendingCount || 0,
      failedTransactions: t.failedCount || 0,
      averageTransaction: t.paidCount ? round2(Number(t.paidNow) / t.paidCount) : 0,
    },
    byStatus: (result?.byStatus || []).map((row) => ({
      status: row._id,
      count: row.count,
      amount: round2(row.amount),
    })),
    monthly: fillMonths(result?.monthly, keys, ["revenue", "refunds", "transactions"]),
    byCategory: (categoryResult || []).map((row) => ({
      categoryName: row.categoryName,
      revenue: round2(row.revenue),
      orders: row.orders,
    })),
    topSellers: (sellerResult || []).map((row) => ({
      ...row,
      sellerId: String(row.sellerId),
      revenue: round2(row.revenue),
      gross: round2(row.gross),
      refunded: round2(row.refunded),
    })),
    recentRefunds: refunds.map((row) => ({
      id: String(row._id),
      orderNumber: row.orderNumber || "",
      listingTitle: row.listingTitle || "",
      amount: round2(row.amount),
      refundReason: row.refundReason || "",
      refundedAt: row.refundedAt,
      refundId: row.refundId || null,
    })),
  };
}
