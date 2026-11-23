-- The review's own Google Maps link, as Serper sends it with each review. Null for reviews saved before this column:
-- the app rebuilds their link from gbp_review_id and the location's CID (src/server/serper/review-link.ts).
ALTER TABLE public.reviews ADD COLUMN review_url text;
