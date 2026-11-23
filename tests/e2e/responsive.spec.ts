import { expect, test } from "./fixtures";
import { LOCATIONS, USERS } from "./global-setup";
import { loginViaApi } from "./helpers";

/**
 * Layout at phone, tablet and desktop widths: the page never scrolls sideways, and nothing sticks out of its card
 * (a .MuiPaper-root). Content inside an area meant to scroll (overflow auto / scroll / hidden, e.g. data grids and wide
 * tables) is allowed to be wider than the card.
 *
 * RESPONSIVE_AUDIT=1 checks more widths, saves a screenshot of each page and reports every problem instead of failing on
 * the first page (used to find them; see test-results/responsive).
 */
const AUDIT = !!process.env.RESPONSIVE_AUDIT;
const WIDTHS = AUDIT ? [360, 390, 600, 768, 900, 1024, 1280, 1440] : [360, 768, 1280];

const PAGES: { name: string; path: string; ready: string }[] = [
  { name: "home", path: "/", ready: "main" },
  { name: "overview", path: "/dashboard?tab=overview&period=all", ready: "main .MuiPaper-root" },
  { name: "reputation", path: "/dashboard?tab=reputation&period=all", ready: "main .MuiPaper-root" },
  { name: "sentiment", path: "/dashboard?tab=sentiment&period=all", ready: "main .MuiPaper-root" },
  { name: "intelligence", path: "/dashboard?tab=intelligence&period=all", ready: "text=Review Theme Trends" },
  { name: "extraction", path: "/extraction", ready: "main .MuiDataGrid-root" },
  { name: "location", path: `/locations/${LOCATIONS.alpha.id}`, ready: "main .MuiPaper-root" },
  { name: "users", path: "/admin/users", ready: "main .MuiDataGrid-root" },
  { name: "guide", path: "/guide", ready: "main" },
];

interface Problem {
  what: string;
  px: number;
}

/** Runs in the page: horizontal page scroll, and elements whose box leaves their card. */
function findProblems(): Problem[] {
  const out: Problem[] = [];
  const doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth + 1) out.push({ what: "page scrolls sideways", px: doc.scrollWidth - window.innerWidth });
  const describe = (el: Element) => {
    const cls = typeof el.className === "string" ? el.className.split(/\s+/).find((c) => c.startsWith("Mui") && !c.includes("-root-")) : "";
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50);
    return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""} "${text}"`;
  };
  const clips = (el: Element) => {
    const s = getComputedStyle(el);
    return /(auto|scroll|hidden|clip)/.test(s.overflowX);
  };
  const seen = new Set<Element>();
  for (const card of document.querySelectorAll("main .MuiPaper-root")) {
    if (card.closest(".MuiPopover-root, .MuiDrawer-root, .MuiDialog-root, [role=tooltip]")) continue;
    const box = card.getBoundingClientRect();
    if (box.width === 0) continue;
    for (const el of card.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Inside something that clips or scrolls (between the element and the card): not visible past the card.
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== card) {
        if (clips(p)) {
          clipped = true;
          break;
        }
        p = p.parentElement;
      }
      if (clipped) continue;
      const over = Math.max(r.right - box.right, box.left - r.left);
      if (over > 1.5) {
        // Report the outermost element that sticks out, not each of its children.
        if ([...seen].some((s) => s.contains(el))) continue;
        seen.add(el);
        out.push({ what: describe(el), px: Math.round(over) });
      }
    }
  }
  return out;
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const pg of PAGES) {
      test(`${pg.name} fits`, async ({ page }, info) => {
        test.setTimeout(60_000);
        await loginViaApi(page, USERS.admin.email);
        await page.goto(pg.path);
        await page.locator(pg.ready).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(500); // charts measure themselves after the first paint
        const problems = await page.evaluate(findProblems);
        if (AUDIT) {
          await page.screenshot({ path: info.outputPath(`${pg.name}-${width}.png`), fullPage: true });
          console.log(`AUDIT ${pg.name} @${width}: ${problems.length ? problems.map((p) => `${p.what} +${p.px}px`).join(" | ") : "ok"}`);
          return;
        }
        expect(problems, `${pg.name} at ${width}px`).toEqual([]);
      });
    }
  });
}
