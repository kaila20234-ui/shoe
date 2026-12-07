import { NewsletterSubscriber, StoreSettings } from '../../models/index.js';
import ApiError from '../../utils/ApiError.js';
import { buildMeta, parsePagination } from '../../utils/paginate.js';

export async function subscribe(email) {
  const storeSettings = await StoreSettings.findById('store');
  if (storeSettings?.newsletterEnabled === false) {
    throw new ApiError(403, 'FORBIDDEN', 'Newsletter signups are currently paused');
  }
  try {
    await NewsletterSubscriber.updateOne(
      { email },
      { $setOnInsert: { email } },
      { upsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
}

export async function listSubscribers(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.email = new RegExp(escaped, 'i');
  }
  const [items, total] = await Promise.all([
    NewsletterSubscriber.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    NewsletterSubscriber.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(page, limit, total) };
}
