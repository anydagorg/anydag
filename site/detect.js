/* Which system the visitor is on, from what the browser says about itself: "linux", "windows",
   "mac", "phone" (any phone or tablet — the app runs on none), or null when it is none of these.
   It reads nothing but its argument, so test/site-downloads.test.ts runs it without a browser. */

globalThis.anydagSystem = ({ userAgent = "", platform = "", maxTouchPoints = 0, mobile = false, narrow = false }) => {
  if (mobile || narrow || /android|iphone|ipad|ipod|mobile/i.test(userAgent)) return "phone";
  /* An iPad asking for the desktop site says it is a Mac; no Mac has a touch screen. */
  if (/^mac/i.test(platform) || /macintosh|mac os x/i.test(userAgent)) return maxTouchPoints > 1 ? "phone" : "mac";
  if (/^win/i.test(platform) || /windows/i.test(userAgent)) return "windows";
  /* ChromeOS says X11, and its platform can say Linux; the AppImage does not run on it. */
  if (/\bcros\b|chrome ?os/i.test(`${userAgent} ${platform}`)) return null;
  if (/linux/i.test(`${platform} ${userAgent}`)) return "linux";
  return null;
};
