const onVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
/** The site's public address, without a slash at the end. Vercel knows it by itself. Empty when nobody said. */
export const SITE = (process.env.APP_URL || (onVercel ? `https://${onVercel}` : "")).replace(/\/$/, "");
