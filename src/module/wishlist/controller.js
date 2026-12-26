import { collection } from "../../config/db.js";
import { PUBLIC_LISTING_STATUSES } from "../../config/constants.js";
import {
  getPublicListingsByIds,
  findRawListingById,
  serializeListing,
} from "../listings/model.js";
import { httpError, toId, validId } from "../../utils/helpers.js";

function normalizeWishlist(doc) {
  if (!Array.isArray(doc?.wishlist)) return [];
  return doc.wishlist.map(String);
}

async function readWishlist(userId) {
  const doc = await collection("user").findOne(
    { _id: toId(userId) },
    { projection: { wishlist: 1 } },
  );
  return normalizeWishlist(doc);
}

export async function getWishlist(req, res) {
  const ids = await readWishlist(req.user.id);
  const listings = await getPublicListingsByIds(ids);
  res.json({
    success: true,
    data: listings.map(serializeListing),
    total: listings.length,
    ids: listings.map((listing) => String(listing._id)),
  });
}

export async function addToWishlist(req, res) {
  const { listingId } = req.params;
  if (!validId(listingId)) throw httpError(400, "Invalid listing ID");
  const listing = await findRawListingById(listingId);
  if (!listing || !PUBLIC_LISTING_STATUSES.includes(listing.status)) {
    throw httpError(404, "Listing not found");
  }

  await collection("user").updateOne(
    { _id: toId(req.user.id), wishlist: { $ne: listingId } },
    { $push: { wishlist: { $each: [listingId], $position: 0 } } },
  );
  const ids = await readWishlist(req.user.id);
  res.json({
    success: true,
    message: "Added to wishlist",
    data: { listingId, wishlisted: true, count: ids.length },
  });
}

export async function removeFromWishlist(req, res) {
  const { listingId } = req.params;
  if (!validId(listingId)) throw httpError(400, "Invalid listing ID");

  await collection("user").updateOne(
    { _id: toId(req.user.id) },
    { $pull: { wishlist: { $in: [listingId, toId(listingId)] } } },
  );
  const ids = await readWishlist(req.user.id);
  res.json({
    success: true,
    message: "Removed from wishlist",
    data: { listingId, wishlisted: false, count: ids.length },
  });
}
