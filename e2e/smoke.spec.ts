import { expect, test, type Page, type Route } from "@playwright/test";

function distanceMeters(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lat1, lng1] = coords[i - 1]!;
    const [lat2, lng2] = coords[i]!;
    const mLat = (lat2 - lat1) * 111_320;
    const mLng =
      (lng2 - lng1) *
      111_320 *
      Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
    total += Math.hypot(mLat, mLng);
  }
  return total;
}

function mockedCoordsFromRequest(route: Route): [number, number][] {
  if (route.request().method() === "POST") {
    const body = route.request().postDataJSON() as {
      coordinates?: [number, number][];
    };
    return body.coordinates ?? [];
  }
  const pathname = new URL(route.request().url()).pathname;
  const encoded = pathname.split("/walking/")[1] ?? "";
  return encoded
    .split(";")
    .map((pair) => {
      const [lng, lat] = pair.split(",").map(Number);
      return [lat, lng] as [number, number];
    })
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
}

async function mockMapbox(page: Page) {
  const fulfillDirections = async (route: Route) => {
    const coords = mockedCoordsFromRequest(route);
    const distance = Math.max(1, distanceMeters(coords));
    const geometry = coords.map(([lat, lng]) => [lng, lat]);
    const steps = coords.slice(0, -1).map(([lat, lng], i) => ({
      distance: Math.max(1, distance / Math.max(1, coords.length - 1)),
      duration: Math.max(1, distance / 1.4 / Math.max(1, coords.length - 1)),
      name: "Test Street",
      maneuver: {
        type: i === 0 ? "depart" : "turn",
        modifier: i === 0 ? undefined : "right",
        location: [lng, lat],
        instruction: i === 0 ? "Start on Test Street" : "Turn right onto Test Street",
      },
    }));

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        routes: [
          {
            distance,
            duration: distance / 1.4,
            geometry: { coordinates: geometry },
            legs: [{ steps }],
          },
        ],
      }),
    });
  };

  const fulfillMatching = async (route: Route) => {
    const coords = mockedCoordsFromRequest(route);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        matchings: [
          {
            confidence: 0.2,
            distance: Math.max(1, distanceMeters(coords)),
            geometry: {
              coordinates: coords.map(([lat, lng]) => [lng, lat]),
            },
          },
        ],
      }),
    });
  };

  const fulfillReverseGeocode = async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        features: [
          {
            text: "Test Street",
            place_type: ["street"],
          },
        ],
      }),
    });
  };

  await page.route("**/api/mapbox/walking-directions", fulfillDirections);
  await page.route("**/api/mapbox/walking-matching", fulfillMatching);
  await page.route("**/api/mapbox/geocode-reverse", fulfillReverseGeocode);
  await page.route("**/directions/v5/mapbox/walking/**", fulfillDirections);
  await page.route("**/matching/v5/mapbox/walking/**", fulfillMatching);
  await page.route("**/geocoding/v5/mapbox.places/**", fulfillReverseGeocode);
}

test.describe("smoke", () => {
  test.beforeEach(async ({ page }) => {
    await mockMapbox(page);
  });

  test("home redirects to marketing landing", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/landing\.html$/);
    await expect(
      page.getByRole("link", { name: "PaceCasso home" }),
    ).toBeVisible();
  });

  test("landing has one main button, Create", async ({ page }) => {
    await page.goto("/landing.html");
    await expect(
      page.locator("#site-nav").getByRole("link", { name: "Create", exact: true }),
    ).toHaveAttribute("href", "/create");
  });

  test("create offers upload and draw", async ({ page }) => {
    await page.goto("/create");
    await expect(page.getByRole("link", { name: /^Draw / })).toBeVisible();
    await page.getByRole("link", { name: /^Upload .*New York City only/ }).click();
    await expect(page).toHaveURL(/\/draw$/);
    await expect(page.getByText("New York City only for now.")).toBeVisible();
    await expect(page.getByText("Choose picture")).toBeVisible();
  });

  test("draw goes from the city straight to the map, and back", async ({ page }) => {
    await page.goto("/create");
    await page.getByRole("link", { name: /^Draw / }).click();
    await page.locator("#city-picker").selectOption("chicago", { timeout: 30_000 });
    await page.getByRole("button", { name: /^Draw in Chicago/ }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.locator("#city-picker")).toBeVisible();
  });

  test("a drawing is still there after leaving, until Start over", async ({ page }) => {
    await page.goto("/create/draw");
    await page.getByRole("button", { name: /^Draw in/ }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Freehand", exact: true }).click();
    const map = (await page.locator(".leaflet-container").boundingBox())!;
    await page.mouse.move(map.x + map.width * 0.5, map.y + map.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(map.x + map.width * 0.7, map.y + map.height * 0.7, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator(".pace-otg-point")).toHaveCount(2);
    await page.goto("/");
    await page.goto("/create");
    await page.getByRole("link", { name: /^Draw / }).click();
    await expect(page.locator(".pace-otg-point")).toHaveCount(2, { timeout: 30_000 });
    await page.getByRole("button", { name: /start over/i }).first().click();
    await page.getByRole("button", { name: /^Draw in/ }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".pace-otg-point")).toHaveCount(0);
  });

  test("ready-made shapes are still there", async ({ page }) => {
    await page.goto("/create/draw");
    await page.getByRole("button", { name: /ready-made shape/ }).click({ timeout: 30_000 });
    await expect(page.getByText("Ready-to-run artwork")).toBeVisible();
    await expect(page.getByText("Starter shapes")).toBeVisible();
    // having looked at them, DRAW still means drawing
    await page.goto("/create");
    await page.getByRole("link", { name: /^Draw / }).click();
    await expect(page.locator("#city-picker")).toBeVisible({ timeout: 30_000 });
  });

  test("help page loads", async ({ page }) => {
    await page.goto("/help");
    await expect(
      page.getByRole("heading", { level: 1, name: "Help" }),
    ).toBeVisible();
  });
});
